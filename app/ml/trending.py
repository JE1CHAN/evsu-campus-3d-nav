import argparse
import re
from dataclasses import dataclass
from datetime import datetime, timedelta

import numpy as np
from sklearn.cluster import KMeans
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics import pairwise_distances, silhouette_score

EXTRA_STOPWORDS = {
    "ano", "saan", "nasaan", "asa", "diin", "ngain", "ang", "ng", "sa", "ba", "po", "an", "hin",
    "ko", "mo", "kung", "unsa", "ako", "ka", "naman", "pwede", "pwedeng", "pls", "please",
}


@dataclass
class TrendingTopic:
    topic: str
    frequency: int
    top_terms: list[str]


def clean_text(text: str) -> str:
    return re.sub(r"[^a-z0-9\s]", " ", text.lower()).strip()


def choose_k(matrix, k_max: int) -> int:
    n_samples = matrix.shape[0]
    best_k, best_score = 2, -1.0
    for k in range(2, min(k_max, n_samples - 1) + 1):
        labels = KMeans(n_clusters=k, n_init=10, random_state=42).fit_predict(matrix)
        if len(set(labels)) < 2:
            continue
        score = silhouette_score(matrix, labels)
        if score > best_score:
            best_k, best_score = k, score
    return best_k


def cluster_queries(
    queries: list[str], n_clusters: int = 5, top_n: int = 5, auto_k: bool = False
) -> list[TrendingTopic]:
    pairs = [(q, clean_text(q)) for q in queries]
    pairs = [(raw, cleaned) for raw, cleaned in pairs if cleaned]
    if len(pairs) < 2:
        return [TrendingTopic(raw, 1, []) for raw, _ in pairs]
    raw_queries = [raw for raw, _ in pairs]
    cleaned = [c for _, c in pairs]

    vectorizer = TfidfVectorizer(
        stop_words=list(set(TfidfVectorizer(stop_words="english").get_stop_words()) | EXTRA_STOPWORDS),
        ngram_range=(1, 2),
        sublinear_tf=True,
    )
    try:
        matrix = vectorizer.fit_transform(cleaned)
    except ValueError:
        return []
    terms = np.array(vectorizer.get_feature_names_out())

    k = choose_k(matrix, n_clusters) if auto_k else n_clusters
    k = max(1, min(k, matrix.shape[0]))
    model = KMeans(n_clusters=k, n_init=10, random_state=42)
    labels = model.fit_predict(matrix)

    topics: list[TrendingTopic] = []
    for cluster_id in range(k):
        member_idx = np.where(labels == cluster_id)[0]
        if len(member_idx) == 0:
            continue
        centroid = model.cluster_centers_[cluster_id]

        top_terms = terms[np.argsort(centroid)[::-1][:3]].tolist()

        distances = pairwise_distances(matrix[member_idx], centroid.reshape(1, -1)).ravel()
        representative = raw_queries[member_idx[int(np.argmin(distances))]]

        topics.append(TrendingTopic(representative, int(len(member_idx)), top_terms))

    topics.sort(key=lambda t: t.frequency, reverse=True)
    return topics[:top_n]


def run_from_database(days: int, n_clusters: int, top_n: int) -> list[TrendingTopic]:
    from sqlalchemy import delete, select

    from app.database import SessionLocal
    from app.models.entities import SearchLog, TrendingFAQ

    since = datetime.now() - timedelta(days=days)
    with SessionLocal() as db:
        queries = list(
            db.scalars(select(SearchLog.user_query).where(SearchLog.timestamp >= since))
        )
        topics = cluster_queries(queries, n_clusters=n_clusters, top_n=top_n)

        db.execute(delete(TrendingFAQ))
        db.add_all(
            TrendingFAQ(clustered_topic=t.topic[:255], frequency_count=t.frequency) for t in topics
        )
        db.commit()
    print(f"Read {len(queries)} queries from the last {days} days.")
    return topics


DEMO_QUERIES = [
    "where is the registrar", "registrar office location", "saan ang registrar",
    "how do i find the registrar office", "where can i get my transcript at the registrar",
    "library opening hours", "what time does the library open", "library schedule today",
    "is the library open on saturday",
    "where is computer lab 1", "which room is the computer laboratory", "computer lab location",
    "IT building computer lab room number",
    "how to enroll", "enrollment requirements", "when is enrollment", "enrollment schedule this semester",
    "where is the cashier", "where do i pay tuition", "cashier office hours",
]


def main() -> None:
    parser = argparse.ArgumentParser(description="Cluster chat questions into trending FAQs.")
    parser.add_argument("--demo", action="store_true", help="use built-in sample queries (no DB)")
    parser.add_argument("--days", type=int, default=30, help="look-back window for search_logs")
    parser.add_argument("--clusters", type=int, default=5, help="number of K-Means clusters (k)")
    parser.add_argument("--top", type=int, default=5, help="how many trending topics to keep")
    args = parser.parse_args()

    if args.demo:
        topics = cluster_queries(DEMO_QUERIES, n_clusters=args.clusters, top_n=args.top)
    else:
        topics = run_from_database(args.days, args.clusters, args.top)

    for rank, t in enumerate(topics, start=1):
        print(f"{rank}. [{t.frequency:>3}x] {t.topic}   (key terms: {', '.join(t.top_terms)})")


if __name__ == "__main__":
    main()

"""Trending-FAQ job: group similar chat questions with TF-IDF + K-Means.

Pipeline
    search_logs.user_query  ->  clean text  ->  TF-IDF vectors  ->  K-Means  ->  trending_faqs

Run (from the project root):
    python -m app.ml.trending --demo                 # built-in sample questions, no database needed
    python -m app.ml.trending --days 30 --clusters 5 # real run: read search_logs, rewrite trending_faqs

Schedule it (cron / Windows Task Scheduler / APScheduler) to run e.g. nightly.

Why TF-IDF? It turns each question into a vector where words that are distinctive
(e.g. "registrar") weigh more than common ones ("the"). K-Means then groups vectors that
point in similar directions = questions about the same topic.
"""
import argparse
import re
from dataclasses import dataclass
from datetime import datetime, timedelta

import numpy as np
from sklearn.cluster import KMeans
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics import pairwise_distances, silhouette_score

# scikit-learn's built-in stop words are English-only, so we add Tagalog/Waray/Cebuano
# question words that students are likely to type.
EXTRA_STOPWORDS = {
    "ano", "saan", "nasaan", "asa", "diin", "ngain", "ang", "ng", "sa", "ba", "po", "an", "hin",
    "ko", "mo", "kung", "unsa", "ako", "ka", "naman", "pwede", "pwedeng", "pls", "please",
}


@dataclass
class TrendingTopic:
    topic: str              # a real student question closest to the cluster centre (readable label)
    frequency: int          # how many logged questions fell in this cluster
    top_terms: list[str]    # the words that define the cluster (handy for debugging)


# ---------------------------------------------------------------- text + maths
def clean_text(text: str) -> str:
    """Lowercase, strip punctuation. Keep it simple — TF-IDF handles the rest."""
    return re.sub(r"[^a-z0-9\s]", " ", text.lower()).strip()


def choose_k(matrix, k_max: int) -> int:
    """Pick the k (2..k_max) with the best silhouette score (higher = tighter, better-separated clusters).
    Optional helper: use it when you don't know how many topics exist."""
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
    """Group `queries` and return the `top_n` biggest clusters, largest first."""
    # Keep original text for display, cleaned text for the maths. Drop empty rows.
    pairs = [(q, clean_text(q)) for q in queries]
    pairs = [(raw, cleaned) for raw, cleaned in pairs if cleaned]
    if len(pairs) < 2:
        return [TrendingTopic(raw, 1, []) for raw, _ in pairs]
    raw_queries = [raw for raw, _ in pairs]
    cleaned = [c for _, c in pairs]

    # 1) TF-IDF: text -> numeric matrix (rows = questions, columns = words / word pairs)
    vectorizer = TfidfVectorizer(
        stop_words=list(set(TfidfVectorizer(stop_words="english").get_stop_words()) | EXTRA_STOPWORDS),
        ngram_range=(1, 2),   # single words AND two-word phrases ("computer lab")
        sublinear_tf=True,    # dampen repeated words
    )
    try:
        matrix = vectorizer.fit_transform(cleaned)
    except ValueError:  # every word was a stop word
        return []
    terms = np.array(vectorizer.get_feature_names_out())

    # 2) K-Means: can't have more clusters than questions
    k = choose_k(matrix, n_clusters) if auto_k else n_clusters
    k = max(1, min(k, matrix.shape[0]))
    model = KMeans(n_clusters=k, n_init=10, random_state=42)  # random_state = reproducible results
    labels = model.fit_predict(matrix)

    # 3) Turn each cluster into a human-readable trending topic
    topics: list[TrendingTopic] = []
    for cluster_id in range(k):
        member_idx = np.where(labels == cluster_id)[0]
        if len(member_idx) == 0:
            continue
        centroid = model.cluster_centers_[cluster_id]

        # Defining words = the highest-weighted terms of the cluster centre
        top_terms = terms[np.argsort(centroid)[::-1][:3]].tolist()

        # Representative question = the member closest to the centre
        distances = pairwise_distances(matrix[member_idx], centroid.reshape(1, -1)).ravel()
        representative = raw_queries[member_idx[int(np.argmin(distances))]]

        topics.append(TrendingTopic(representative, int(len(member_idx)), top_terms))

    topics.sort(key=lambda t: t.frequency, reverse=True)
    return topics[:top_n]


# ---------------------------------------------------------------- database I/O
def run_from_database(days: int, n_clusters: int, top_n: int) -> list[TrendingTopic]:
    # Imported here so `--demo` works even without a configured database.
    from sqlalchemy import delete, select

    from app.database import SessionLocal
    from app.models.entities import SearchLog, TrendingFAQ

    since = datetime.now() - timedelta(days=days)
    with SessionLocal() as db:
        queries = list(
            db.scalars(select(SearchLog.user_query).where(SearchLog.timestamp >= since))
        )
        topics = cluster_queries(queries, n_clusters=n_clusters, top_n=top_n)

        # Replace the old results atomically: readers never see a half-empty table.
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

import { getBuildingDirectory } from "./building-directory-data.js";

const MAX_STAFF_PER_OFFICE = 3;

function escapeHtml(str = "") {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function renderFacultyRow(member) {
  const avatarHtml = member.avatar
    ? `<img src="${escapeHtml(member.avatar)}" alt="${escapeHtml(member.name)}" />`
    : `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
         <circle cx="12" cy="8" r="4"></circle>
         <path d="M5 20a7 7 0 0 1 14 0"></path>
       </svg>`;

  return `
    <li class="bp-faculty-row">
      <div class="bp-faculty-avatar" title="Profile picture placeholder">
        ${avatarHtml}
      </div>
      <div class="bp-faculty-details">
        <div class="bp-faculty-name">${escapeHtml(member.name)}</div>
        ${member.rank ? `<div class="bp-faculty-line">${escapeHtml(member.rank)}</div>` : ""}
        ${member.position ? `<div class="bp-faculty-line">${escapeHtml(member.position)}</div>` : ""}
        ${member.email ? `<div class="bp-faculty-line bp-faculty-email">${escapeHtml(member.email)}</div>` : ""}
      </div>
    </li>
  `;
}

function renderOfficeStaffList(staff, expanded) {
  if (!staff || !staff.length) {
    return `<p class="bp-empty-note">Faculty &amp; staff list coming soon.</p>`;
  }

  const visible = expanded ? staff : staff.slice(0, MAX_STAFF_PER_OFFICE);
  return `
    <ul class="bp-faculty-list">
      ${visible.map(renderFacultyRow).join("")}
    </ul>
  `;
}

function renderOfficeAccordion(office) {
  const staff = Array.isArray(office.staff) ? office.staff : [];
  const staffCount = staff.length;
  const hasMore = staffCount > MAX_STAFF_PER_OFFICE;
  const remaining = staffCount - MAX_STAFF_PER_OFFICE;

  const metaParts = [];
  if (office.floor) metaParts.push(office.floor);
  if (staffCount > 0) {
    metaParts.push(`${staffCount} ${staffCount === 1 ? "member" : "members"}`);
  }

  return `
    <li class="bp-office-row t-acc" data-open="false" data-office-id="${escapeHtml(office.id)}">
      <button type="button" class="bp-office-trigger t-acc-head" aria-expanded="false">
        <span class="bp-office-main">
          <span class="bp-office-name">${escapeHtml(office.name)}</span>
          ${
            metaParts.length
              ? `<span class="bp-office-meta">${escapeHtml(metaParts.join(" · "))}</span>`
              : ""
          }
        </span>
        <span class="bp-office-action">
          <span class="bp-office-cta">Faculty &amp; Staff</span>
          <span class="t-acc-chevron" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
              <path d="M4 6.5L8 10.5L12 6.5" />
            </svg>
          </span>
        </span>
      </button>

      <div class="t-acc-panel">
        <div class="t-acc-panel-inner">
          <div class="bp-office-staff-inner" data-staff-slot="${escapeHtml(office.id)}">
            ${renderOfficeStaffList(staff, false)}
            ${
              hasMore
                ? `<button type="button" class="bp-show-more-btn" data-staff-more="${escapeHtml(office.id)}" data-expanded="false">
                    Show more (+${remaining})
                  </button>`
                : ""
            }
          </div>
        </div>
      </div>
    </li>
  `;
}

function renderRoomsList(rooms) {
  if (!rooms || !rooms.length) return "";
  return `
    <ul class="bp-room-list">
      ${rooms
        .map(
          (room) => `
            <li class="bp-room-row">
              <span class="bp-room-name">${escapeHtml(room.name)}</span>
              ${room.floor ? `<span class="bp-room-floor">${escapeHtml(room.floor)}</span>` : ""}
            </li>
          `
        )
        .join("")}
    </ul>
  `;
}

/**
 * Renders box-free Offices (with per-office Faculty & Staff disclosure)
 * and Rooms inside building-panel.js.
 */
export function renderBuildingDirectorySections(containerEl, buildingName, fallbackRooms = []) {
  if (!containerEl) return;

  const dir = getBuildingDirectory(buildingName);
  const offices = dir.offices || [];
  const rooms =
    dir.rooms && dir.rooms.length
      ? dir.rooms
      : (fallbackRooms || []).map((r) =>
          typeof r === "string"
            ? { floor: "", name: r }
            : { floor: r.floor || "", name: r.name || "" }
        );

  const officeById = new Map(offices.map((o) => [o.id, o]));

  if (!offices.length && !rooms.length) {
    containerEl.innerHTML = `
      <section class="bp-dir-section">
        <h3 class="bp-dir-heading">Directory</h3>
        <p class="bp-empty-note">No offices or rooms listed yet.</p>
      </section>
    `;
    return;
  }

  containerEl.innerHTML = `
    ${
      offices.length
        ? `
          <section class="bp-dir-section">
            <div class="bp-dir-head">
              <h3 class="bp-dir-heading">Offices</h3>
              <span class="bp-dir-hint">Tap an office to view staff</span>
            </div>
            <ul class="bp-office-list">
              ${offices.map(renderOfficeAccordion).join("")}
            </ul>
          </section>
        `
        : ""
    }

    ${
      rooms.length
        ? `
          <section class="bp-dir-section ${offices.length ? "bp-dir-section--divided" : ""}">
            <h3 class="bp-dir-heading">Rooms</h3>
            ${renderRoomsList(rooms)}
          </section>
        `
        : ""
    }
  `;

  // Single delegated handler keeps transitions smooth without tearing down the DOM
  containerEl.onclick = (e) => {
    const head = e.target.closest(".t-acc-head");
    if (head) {
      const acc = head.closest(".t-acc");
      const open = acc.getAttribute("data-open") === "true";
      acc.setAttribute("data-open", String(!open));
      head.setAttribute("aria-expanded", String(!open));
      return;
    }

    const moreBtn = e.target.closest("[data-staff-more]");
    if (moreBtn) {
      const officeId = moreBtn.dataset.staffMore;
      const office = officeById.get(officeId);
      if (!office) return;

      const expanded = moreBtn.dataset.expanded !== "true";
      moreBtn.dataset.expanded = String(expanded);

      const slot = containerEl.querySelector(`[data-staff-slot="${CSS.escape(officeId)}"]`);
      const listNode = slot?.querySelector(".bp-faculty-list");
      if (listNode) {
        const visible = expanded ? office.staff : office.staff.slice(0, MAX_STAFF_PER_OFFICE);
        listNode.innerHTML = visible.map(renderFacultyRow).join("");
      }

      const remaining = office.staff.length - MAX_STAFF_PER_OFFICE;
      moreBtn.textContent = expanded ? "Show less" : `Show more (+${remaining})`;
    }
  };
}
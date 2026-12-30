// A visible UI number is local to one list and can be reused. Check the
// entire backup before offering any write, including rows already decided.
function checkedImport(raw) {
  const blocked = () => {
    dialog("notice", "Import blocked",
      "<p>These changes don’t match this review. Open the original project and comparison to restore this backup.</p>");
    return null;
  };
  if (raw?.product !== "UI review" || !Array.isArray(raw.changes)) return blocked();
  if (raw.version === 1) {
    // Old downloads cannot prove their origin. Show both sides for manual
    // review, even when titles happen to match. Never offer automatic apply.
    const preview = raw.changes.map((item) => {
      const row = byId.get(item.id);
      const target = row ? topics.get(row.topic) + " · " + row.title : "No matching number";
      const label = decisions[item.choice || "open"]?.[0] || "Unknown";
      return '<div class="box"><h4>' + html(item.id) + ' · ' + html(label) + '</h4><p>' +
        html(item.area) + ' · ' + html(item.title) + '</p>' +
        (item.note ? '<p>' + html(item.note) + '</p>' : '') +
        '<p>Here · ' + html(target) + '</p></div>';
    }).join("");
    dialog("notice", "Review older backup",
      "<p>This file has no project or screenshot identifiers. Check the original notes and reapply decisions manually.</p>" + preview);
    return null;
  }
  if (raw.version !== 2 || !raw.entries || raw.changes.length !== Object.keys(raw.entries).length)
    return blocked();
  const seen = new Set();
  for (const item of raw.changes) {
    const row = byId.get(item?.id);
    if (!row || seen.has(row.id) || !Object.hasOwn(raw.entries, row.id) ||
        !item.identity || item.identity !== DATA.bindings?.[row.id] ||
        item.title !== (row.originalTitle ?? row.title) || item.area !== topics.get(row.topic) ||
        !equal(item, raw.entries[row.id])) return blocked();
    seen.add(row.id);
  }
  return validate(raw);
}

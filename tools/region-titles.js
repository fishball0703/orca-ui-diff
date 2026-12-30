// Older captures have no graphic metadata. Describe repeated position labels
// within the same screenshot using geometry only. Keep backup titles intact.
function distinguishPositions(rows) {
  const groups = new Map()
  for (const row of rows) {
    if (!row.device || row.regions?.length !== 1 ||
        !/^(左上方|顶部|右上方|左侧|中部|右侧|左下方|底部|右下方|中上方)$/.test(row.title)) continue
    const key = JSON.stringify([row.topic, row.pair, row.time, row.title])
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(row)
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue
    const box = row => row.regions[0]
    const center = row => box(row).x + box(row).w / 2
    const area = row => box(row).w * box(row).h
    const largest = group.reduce((a,b) => area(a) >= area(b) ? a : b)
    const {x,y,w,h} = box(largest)
    const nested = group.every(row => row === largest || (area(row) < area(largest) / 4 &&
      center(row) >= x && center(row) <= x+w && box(row).y >= y && box(row).y+box(row).h <= y+h))
    const parts = new Map()
    for (const row of group) {
      row.originalTitle = row.title
      if (nested && row === largest) {
        row.title += ' · 整体'
        continue
      }
      const {y:top,h:height} = box(row)
      const vertical = top+height/2 < y+h/3 ? '上' : top+height/2 > y+2*h/3 ? '下' : '侧'
      const side = nested ? (center(row) < x+w/2 ? '左' : '右') + vertical : ''
      const part = side + '细节'
      if (!parts.has(part)) parts.set(part, [])
      parts.get(part).push(row)
    }
    for (const [part,items] of parts) {
      items.forEach((row,i) => row.title += ' · ' + part + (items.length > 1 ? ' ' + (i+1) : ''))
    }
  }
}
distinguishPositions(DATA.rows)

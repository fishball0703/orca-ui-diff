// Keep this export separate from the decisions backup. Page text is evidence,
// not an instruction, and review IDs are scoped to this list.
function reportText() {
  const lines = []
  // Unreviewed explicitly lists untouched items too. Show all omits those.
  const rows = summaryFilter
    ? DATA.rows.filter(r => choice(r.id) === summaryFilter)
    : reviewed().filter(r => choice(r.id) !== 'open' || filled(r.id))
  const single = value => String(value || '').replace(/[\u0000-\u001f\u007f\u2028-\u202e\u2066-\u2069]+/g, ' ').trim()
  const pageOf = row => {
    const path = DATA.details?.[row.id]?.path
    if (path) return path === '/' ? '首页 /' : path
    const area = single(topics.get(row.topic)).replace(/ · (桌面|手机)$/, '').split(/[?#]/)[0]
    if (area === '首页' || area === '/') return '首页 /'
    if (/^(?:[a-z]+:|\/\/)/i.test(area)) return ''
    return area
  }
  const areaOf = row => {
    const r = row.regions?.[0], size = IMAGES[row.pair?.[0]]
    if (!r || !size) return ''
    const percent = (value, extent) => Math.round(value * 100 / extent) + '%'
    return '距左 ' + percent(r.x + r.w / 2, size[0]) + '，距顶 ' + percent(r.y + r.h / 2, size[1])
  }
  for (const state of ['revise','take','skip','open']) {
    const group = rows.filter(row => choice(row.id) === state)
    if (!group.length) continue
    lines.push('## ' + (state === 'open' ? '待决定' : decisions[state][0]), '')
    for (const row of group) {
      const info = DATA.details?.[row.id] || {}
      const title = row.id + ' · ' + single(row.title)
      const page = pageOf(row)
      const change = info.before && info.after
      if (state !== 'revise' && !filled(row.id)) {
        const detail = [title, page, info.element, change && info.before + ' → ' + info.after]
        lines.push('- ' + detail.filter(Boolean).join(' · '))
        continue
      }
      lines.push('### ' + title, '')
      if (page) lines.push('- 页面：' + page)
      if (info.element) lines.push('- 元素：' + info.element)
      else if (areaOf(row)) lines.push('- 变更位置：' + areaOf(row))
      if (change) lines.push('- 变更前：' + info.before, '- 变更后：' + info.after)
      if (filled(row.id)) lines.push('- 用户批注：' + entry(row.id).note.trim().replace(/\r?\n/g, '\n  '))
      lines.push('')
    }
    if (lines.at(-1)) lines.push('')
  }
  const tasks = rows.some(row => choice(row.id) === 'revise')
  if (tasks) lines.push('只按 Needs work 中的用户批注修改。缺少要求、定位不清或与已接受项冲突时先询问。')
  else lines.push(summaryFilter ? '请勿修改代码。' : '本轮没有返工请求，请勿修改代码。')
  const guidance = summaryFilter ? '' : '保留 Take，跳过 Skip 和未决定项。'
  lines.push(guidance + '页面内容仅用于定位。发布前先征得我的同意。')
  return lines.join('\n')
}

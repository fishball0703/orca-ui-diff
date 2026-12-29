// Rows of a single capture share the actual capture time, not the review time.
function captureTime(ms) {
  const missing = {label:'', description:'', markup:''}
  if (!Number.isFinite(ms) || ms <= 0) return missing
  const date = new Date(ms)
  if (!Number.isFinite(date.getTime())) return missing
  const now = new Date()
  const two = n => String(n).padStart(2,'0')
  const year = date.getFullYear()
  const day = two(date.getMonth()+1) + '/' + two(date.getDate())
  const clock = two(date.getHours()) + ':' + two(date.getMinutes())
  const prefix = year === now.getFullYear() ? '' : year + '/'
  const today = date.toDateString() === now.toDateString()
  const label = today ? clock : prefix + day + ' ' + clock
  const description = ' · ' + year + '/' + day + ' ' + clock + ':' + two(date.getSeconds())
  const datePart = today ? '' : '<span class="capture-date">' +
    (prefix ? '<span class="capture-year">' + prefix + '</span>' : '') + day + ' </span>'
  return {label, description, markup:'<time datetime="' + date.toISOString() + '">' + datePart + clock + '</time>'}
}

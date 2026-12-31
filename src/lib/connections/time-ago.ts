/** "5 min ago" for the last week, then a short date. Same wording as the website. */
export function timeAgo(value: string, now = Date.now()) {
  const minutes = Math.max(0, Math.floor((now - Date.parse(value)) / 60000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h ago`;
  if (minutes < 10080) return `${Math.floor(minutes / 1440)} d ago`;
  return new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(minutes > 525600 && { year: 'numeric' }) });
}

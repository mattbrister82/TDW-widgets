function obsDate(m) {
  if (m.obsTime) return new Date(m.obsTime * 1000);
  if (m.reportTime) return new Date(m.reportTime);
  return new Date(NaN); // no time: never shown as "now"
}

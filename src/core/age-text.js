// A short age from whole minutes: "12m", "1h", "1h 5m" (owner, 19 Dec 2026: was "1h5")
const ageShort = (m) => (m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}`);

export default {
  testMatch: 'reports.pw.mjs',
  fullyParallel: true,
  workers: 2,
  use: { serviceWorkers: 'block', timezoneId: 'Asia/Jakarta', viewport: { width: 1440, height: 950 } },
};

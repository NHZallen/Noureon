// What this computer is called in the settings: the browser and the system ("Chrome · Windows").
export function computerName(win = globalThis) {
  const agent = win.navigator?.userAgentData;
  const brand = agent?.brands?.map((one) => one.brand).find((name) => !/Not|Chromium/i.test(name)) || 'Chrome';
  return [brand.replace('Google ', '').replace('Microsoft ', ''), agent?.platform].filter(Boolean).join(' · ');
}

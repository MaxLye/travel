// 这个网址能不能用 passkey：浏览器规定要用网域（不能是 IP），而且要 https；localhost 是例外，让人在自己的电脑上试
export const canPasskeyAt = ({ hostname: h, protocol }: { hostname: string; protocol: string }) => h === 'localhost' || h.endsWith('.localhost') || protocol === 'https:' && !/^[\d.]+$|:/.test(h) && h.includes('.');

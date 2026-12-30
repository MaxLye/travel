// Whether passkeys work at this address: browsers require a domain name (not an IP) and https. localhost is the exception, so people can try it on their own computer
export const canPasskeyAt = ({ hostname: h, protocol }: { hostname: string; protocol: string }) => h === 'localhost' || h.endsWith('.localhost') || protocol === 'https:' && !/^[\d.]+$|:/.test(h) && h.includes('.');

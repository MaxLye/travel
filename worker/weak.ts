// The first passwords an attacker tries (only those with 8 characters or more; upper and lower case are the same)
const COMMON = new Set(`password password1 password12 password123 password1234 password! password1! p@ssword p@ssw0rd p@ssword1 passw0rd passw0rd1 pa55word pass1234 pass12345 mypassword newpassword
12345678 123456789 1234567890 0123456789 01234567 87654321 987654321 9876543210 0987654321 123123123 12341234 123412345 123456123456 12121212 13131313 11223344 1122334455 112233445566 147258369 159357159 741852963 789456123 963852741 121212121
qwertyui qwertyuiop qwerty12 qwerty123 qwerty1234 qwerty12345 qwer1234 qwer12345 asdfghjk asdfghjkl asdf1234 zxcvbnm1 zxcvbnm123 1q2w3e4r 1q2w3e4r5t q1w2e3r4 q1w2e3r4t5 1qaz2wsx 1qaz2wsx3edc zaq12wsx zaq1zaq1 qazwsxedc qazwsx123 1qazxsw2 q1q1q1q1
abc12345 abcd1234 abcde123 abc123456 abcdefgh abcdefg1 abcd12345 a1234567 a12345678 a123456789 aa123456 aa12345678 aaa12345 1234abcd 12345abc 123456aa 123456ab 123456abc 1234567a 12345678a 123456789a
iloveyou iloveyou1 iloveyou2 iloveu123 sunshine sunshine1 princess princess1 football football1 baseball baseball1 superman superman1 batman123 pokemon1 pokemon123 dragon123 monkey123 michelle jennifer jessica1 charlie1 whatever trustno1 starwars starwars1 computer internet samsung1 samsung123 liverpool liverpool1 chelsea1 arsenal1 manchester blink182 butterfly chocolate corvette
welcome1 welcome12 welcome123 letmein1 letmein123 changeme changeme1 admin123 admin1234 admin12345 administrator root1234 test1234 test12345 testtest guest123 login123 master123 hello123 hello1234 default1 temp1234 user1234
woaini123 woaini1314 woaini520 woaini521 5201314a 52013145 520131400 1314520a a5201314 5211314a 520520520 13145200 qq123456 qq123456789 wang1234 zhang123 88888888a 168168168 16888888 malaysia malaysia1 malaysia123 singapore singapore1 taiwan123 selangor kualalumpur merdeka1 sayang123 bismillah doraemon doraemon1 travel123 travel1234 holiday123 easytravel`.split(/\s+/));
const RUN = '01234567890123456789 98765432109876543210 abcdefghijklmnopqrstuvwxyz zyxwvutsrqponmlkjihgfedcba qwertyuiopasdfghjklzxcvbnm'.split(' ');
export function weak(pass: string, login = '') {
  const p = pass.toLowerCase(), l = login.toLowerCase();
  return COMMON.has(p) || new Set(p).size < 4 || RUN.some(r => r.includes(p)) || (l.length >= 3 && (p === l || p.replace(/[\d!@#.]+$/, '') === l));
}

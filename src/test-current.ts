import { parseDirectoryListing } from './nemweb.js';

const html = await (await fetch('https://nemweb.com.au/Reports/CURRENT/')).text();
const result = parseDirectoryListing(html, 'CURRENT');
console.log('Items count:', result.items.length);
console.log('Directories:', result.items.filter(i => i.type === 'directory').length);
console.log('First 3:', JSON.stringify(result.items.slice(0, 3), null, 2));

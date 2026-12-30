import { readFile, appendFile, writeFile } from 'node:fs/promises'
const packages = ['three', 'lucide', '@fontsource-variable/manrope', '@fontsource-variable/dm-sans']
const notices = await Promise.all(
  packages.map(async (name) => {
    const license = await readFile('node_modules/' + name + '/LICENSE', 'utf8')
    return name + '\n\n' + license
  }),
)
const text = (await readFile('LICENSE', 'utf8')) + '\n' + notices.join('\n\n')
await writeFile('dist/NOTICES.txt', text)
await appendFile('dist/index.html', '\n<!--\n' + text.replaceAll('-->', '-- >') + '\n-->\n')

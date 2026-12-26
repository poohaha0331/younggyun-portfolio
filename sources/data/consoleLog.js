import * as THREE from 'three/webgpu'

const text = `
╔═ Young Gyun's Park ═══════════════╗
║ Thank you for visiting my portfolio, you sneaky developer!
║ This world is based on Bruno Simon's folio-2025 (MIT license)
║ https://github.com/brunosimon/folio-2025
╚═══════════════════════════════════╝
`
let finalText = ''
let finalStyles = []
const stylesSet = {
    letter: 'color: #ffffff; font: 400 1em monospace;',
    pipe: 'color: #D66FFF; font: 400 1em monospace;',
}
let currentStyle = null
for(let i = 0; i < text.length; i++)
{
    const char = text[i]

    const style = char.match(/[╔║═╗╚╝╔╝]/) ? 'pipe' : 'letter'
    if(style !== currentStyle)
    {
        currentStyle = style
        finalText += '%c'

        finalStyles.push(stylesSet[currentStyle])
    }
    finalText += char
}

export default [finalText, ...finalStyles]
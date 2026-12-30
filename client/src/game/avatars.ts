const ART = '/game-art'

const BLOOK_TO_CHIBI: Record<string, string> = {
  fox: 'chibi-fox',
  panda: 'chibi-panda',
  bot: 'chibi-bot',
  frog: 'chibi-frog',
  cat: 'chibi-cat',
  dragon: 'chibi-dragon',
  wolf: 'chibi-wolf',
  unicorn: 'chibi-unicorn',
  bunny: 'chibi-bunny',
  tiger: 'chibi-tiger',
  lion: 'chibi-lion',
  shark: 'chibi-shark',
}

const EMOJI_TO_CHIBI: Record<string, string> = {
  '🦊': 'chibi-fox',
  '🐼': 'chibi-panda',
  '🤖': 'chibi-bot',
  '🐸': 'chibi-frog',
  '🐱': 'chibi-cat',
  '🐲': 'chibi-dragon',
  '🐉': 'chibi-dragon',
  '🐺': 'chibi-wolf',
  '🦄': 'chibi-unicorn',
  '🐰': 'chibi-bunny',
  '🐯': 'chibi-tiger',
  '🦁': 'chibi-lion',
  '🦈': 'chibi-shark',
}

/** สัตว์เดี่ยวใช้เป็นค่าเริ่มต้น (chibi.png เป็น sprite sheet หลายตัว ห้ามใช้เดี่ยว ๆ) */
const DEFAULT_CHIBI = `${ART}/chibi-fox.png`

/** แปลง avatar (blook id หรือ emoji) เป็น path รูป chibi */
export function blookSprite(avatar: string): string {
  if (!avatar) return DEFAULT_CHIBI
  const lower = avatar.toLowerCase()
  const byId = BLOOK_TO_CHIBI[lower]
  if (byId) return `${ART}/${byId}.png`
  const byEmoji = EMOJI_TO_CHIBI[avatar]
  if (byEmoji) return `${ART}/${byEmoji}.png`
  return DEFAULT_CHIBI
}

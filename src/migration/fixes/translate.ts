/** The languages the fixes write; Thai is the source every other language follows. */
export const FIX_LOCALES = ['en', 'cn'] as const
export type FixLocale = (typeof FIX_LOCALES)[number]
export type Translation = Record<FixLocale, string>

/** What an alt text is written with: the Thai opening word, the treatments, and the names of the doctors. */
export type AltDictionary = {
  /** The opening word of a Thai alt text ("รีวิว ") and what replaces it. */
  prefix: { th: string } & Translation
  /** Treatments by their Thai name, longest match first. */
  terms: Record<string, Translation>
  /** Doctors by the Thai name after "หมอ", spelled in Latin letters. */
  doctors: Record<string, string>
}

/**
 * A Thai alt text such as "รีวิว ฟิลเลอร์ใต้ตา 2 CC + ร้อยไหม 6 เส้น" in another language, or null when any part of it
 * is not in the dictionary: a half-translated text would be worse than the Thai one.
 */
export function translateAlt(alt: string, locale: FixLocale, dictionary: AltDictionary): string | null {
  const hasPrefix = alt.startsWith(dictionary.prefix.th)
  const rest = hasPrefix ? alt.slice(dictionary.prefix.th.length) : alt
  const parts: string[] = []
  for (const part of rest.split(' + ')) {
    const translated = translatePart(part.trim(), locale, dictionary)
    if (translated === null) return null
    parts.push(translated)
  }
  return (hasPrefix ? dictionary.prefix[locale] : '') + parts.join(' + ')
}

/** The longest term that starts the part, then the amount after it. */
function translatePart(part: string, locale: FixLocale, dictionary: AltDictionary): string | null {
  const term = Object.keys(dictionary.terms)
    .filter((key) => part === key || part.startsWith(`${key} `))
    .sort((a, b) => b.length - a.length)[0]
  if (term === undefined) return null
  const name = dictionary.terms[term][locale]
  const amount = part.slice(term.length).trim()
  if (amount === '') return name
  const translated = translateAmount(amount, locale, dictionary)
  return translated === null ? null : `${name}${translated}`
}

/** What follows a treatment, with its leading space or comma: "2 CC", "ข้างละ 1 CC", "6 เส้น", "1 ขวด", "หมอ..." */
function translateAmount(amount: string, locale: FixLocale, dictionary: AltDictionary): string | null {
  if (/^\d+ (CC|Line|U)$/.test(amount)) return ` ${amount}`
  const perSide = /^ข้างละ (\d+) CC$/.exec(amount)
  if (perSide) return locale === 'en' ? ` ${perSide[1]} CC per side` : ` 每侧 ${perSide[1]} CC`
  const threads = /^(\d+) เส้น$/.exec(amount)
  if (threads) return locale === 'en' ? ` ${threads[1]} threads` : ` ${threads[1]} 根`
  const vials = /^(\d+) ขวด$/.exec(amount)
  if (vials) return locale === 'en' ? ` ${vials[1]} ${vials[1] === '1' ? 'vial' : 'vials'}` : ` ${vials[1]} 瓶`
  const doctor = /^หมอ(.+)$/.exec(amount)
  const latin = doctor ? dictionary.doctors[doctor[1]] : undefined
  if (latin) return locale === 'en' ? `, Dr. ${latin}` : ` ${latin}医生`
  return null
}

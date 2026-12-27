type SkillTone = 'offer' | 'need' | 'neutral'

interface SkillChipProps {
  label: string
  tone?: SkillTone
}

const TONE_CLASSES: Record<SkillTone, string> = {
  offer: 'border-[#9a5b3f]/35 bg-[#9a5b3f]/[0.14] text-[#7e432c]',
  need: 'border-[#9a5b3f]/30 bg-[#9a5b3f]/10 text-[#7e432c]',
  neutral: 'border-line bg-panel/70 text-body',
}

export function SkillChip({ label, tone = 'neutral' }: SkillChipProps) {
  return (
    <span
      className={`inline-flex max-w-full items-center rounded-none border px-2.5 py-1 text-left text-xs font-medium leading-5 break-words ${TONE_CLASSES[tone]}`}
    >
      {label}
    </span>
  )
}

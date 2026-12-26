type SkillTone = 'offer' | 'need' | 'neutral'

interface SkillChipProps {
  label: string
  tone?: SkillTone
}

const TONE_CLASSES: Record<SkillTone, string> = {
  offer: 'border-[#5B6CFF]/35 bg-[#5B6CFF]/[0.14] text-[#E0E4FF]',
  need: 'border-[#FF8A3D]/30 bg-[#FF8A3D]/10 text-[#FFD7BD]',
  neutral: 'border-white/10 bg-white/[0.05] text-body',
}

export function SkillChip({ label, tone = 'neutral' }: SkillChipProps) {
  return (
    <span
      className={`inline-flex max-w-full items-center rounded-chip border px-2.5 py-1 text-left text-xs font-medium leading-5 break-words ${TONE_CLASSES[tone]}`}
    >
      {label}
    </span>
  )
}

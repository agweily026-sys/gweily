import { useEffect, useRef, useState } from 'react';
import { Smile } from 'lucide-react';

interface EmojiPickerButtonProps {
  onSelect: (emoji: string) => void;
  align?: 'right' | 'left';
  placement?: 'top' | 'bottom';
  label?: string;
  showLabel?: boolean;
}

const EMOJI_CATEGORIES: { id: string; label: string; emojis: string[] }[] = [
  {
    id: 'faces',
    label: 'مشاعر',
    emojis: [
      '😊', '😁', '😂', '🤣', '🥰', '😍', '😘', '🤗',
      '😄', '😇', '😎', '🤩', '🥳', '😌', '😋', '🤭',
      '😢', '😭', '🥺', '😅', '😴', '🤔', '😮', '🥹',
    ],
  },
  {
    id: 'hearts',
    label: 'قلوب',
    emojis: [
      '❤️', '🧡', '💛', '💚', '💙', '💜', '🤍', '🤎',
      '💖', '💗', '💓', '💞', '💕', '❣️', '💌', '💐',
      '🌹', '🌷', '🌸', '🌺', '✨', '⭐', '🌟', '💫',
    ],
  },
  {
    id: 'hands',
    label: 'تحية',
    emojis: [
      '👍', '👏', '🙌', '🙏', '🤝', '💪', '👌', '✌️',
      '🫶', '🤲', '👋', '🤙', '🫡', '✍️', '🙏🏻', '👍🏻',
    ],
  },
  {
    id: 'celebrate',
    label: 'تهاني',
    emojis: [
      '🎉', '🎊', '🎂', '🎁', '🎈', '🥳', '🏆', '🥇',
      '🎓', '💍', '👑', '🔥', '☀️', '🌙', '☕', '🫖',
      '🍽️', '🍰', '🍉', '🌴', '🌊', '🏡', '✈️', '📸',
    ],
  },
];

export function EmojiPickerButton({
  onSelect,
  align = 'right',
  placement = 'top',
  label = 'إيموشن',
  showLabel = false,
}: EmojiPickerButtonProps) {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState('faces');
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const activeCategory =
    EMOJI_CATEGORIES.find((c) => c.id === category) || EMOJI_CATEGORIES[0];

  return (
    <div className="relative shrink-0" ref={wrapRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="إضافة إيموشن"
        className={`rounded-xl flex items-center justify-center gap-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
          showLabel
            ? 'px-3 py-2 text-[#4F5D6E] dark:text-[#CBD5E1] hover:bg-[#F2F4F7] dark:hover:bg-[#1E2A3A]'
            : 'w-9 h-9 text-[#5A6778] dark:text-[#CBD5E1] hover:bg-[#F2F4F7] dark:hover:bg-[#1E2A3A]'
        }`}
      >
        <Smile className={`w-4 h-4 ${open ? 'text-[#0F5C6E] dark:text-[#DEB05B]' : 'text-[#B38230] dark:text-[#DEB05B]'}`} />
        {showLabel && <span>{label}</span>}
      </button>

      {open && (
        <div
          className={`absolute z-40 w-[264px] bg-white dark:bg-[#151E2B] border border-[#DCE1E8] dark:border-[#2A394E] rounded-2xl shadow-xl p-2.5 ${
            placement === 'top' ? 'bottom-full mb-2' : 'top-full mt-2'
          } ${align === 'left' ? 'left-0' : 'right-0'}`}
        >
          <div className="flex items-center gap-1 pb-2 mb-2 border-b border-[#F0F2F5] dark:border-[#243245] overflow-x-auto">
            {EMOJI_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                  category === cat.id
                    ? 'bg-[#0F5C6E]/12 dark:bg-[#DEB05B]/15 text-[#0F5C6E] dark:text-[#DEB05B]'
                    : 'text-[#5A6778] dark:text-[#9AA8BC] hover:bg-[#F2F4F7] dark:hover:bg-[#1E2A3A]'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-8 gap-1 max-h-44 overflow-y-auto">
            {activeCategory.emojis.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => {
                  onSelect(emoji);
                  setOpen(false);
                }}
                className="w-7 h-7 rounded-lg text-lg leading-none flex items-center justify-center hover:bg-[#F2F4F7] dark:hover:bg-[#1E2A3A] transition-transform active:scale-90 cursor-pointer"
                aria-label={emoji}
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

import { useState } from 'react';
import { Moon, Sun, Palette } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useTheme } from '@/contexts/ThemeContext';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { ThemeCustomizerModal } from './ThemeCustomizerModal';

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const [isCustomizerOpen, setIsCustomizerOpen] = useState(false);

  return (
    <>
      <div className="flex items-center gap-0.5">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setIsCustomizerOpen(true)}
              aria-label="Tuỳ chỉnh giao diện"
              className="h-[26px] w-[26px] text-primary hover:bg-primary-soft"
            >
              <Palette className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">
            Theme Studio — Tuỳ biến giao diện & màu sắc
          </TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleTheme}
              aria-label={theme === 'light' ? 'Chuyển sang nền tối' : 'Chuyển sang nền sáng'}
              className="h-[26px] w-[26px] text-muted-foreground hover:text-foreground hover:bg-muted"
            >
              {theme === 'light' ? (
                <Moon className="h-4 w-4" />
              ) : (
                <Sun className="h-4 w-4" />
              )}
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">
            {theme === 'light' ? 'Chuyển sang nền tối' : 'Chuyển sang nền sáng'}
          </TooltipContent>
        </Tooltip>
      </div>

      <ThemeCustomizerModal
        open={isCustomizerOpen}
        onOpenChange={setIsCustomizerOpen}
      />
    </>
  );
}

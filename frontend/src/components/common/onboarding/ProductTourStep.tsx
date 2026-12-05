import type { ProductTourMedia, ProductTourStep as ProductTourStepDefinition } from './types';

function StepMedia({ media }: { media?: ProductTourMedia }) {
  if (!media) return null;
  if (media.type === 'image') return <img src={media.src} alt={media.alt} className="max-h-56 w-full rounded-lg object-contain" />;
  return (
    <figure>
      <video controls muted playsInline poster={media.poster} className="max-h-56 w-full rounded-lg" onPlay={(event) => { event.currentTarget.muted = true; }}>
        <source src={media.src} />
        Trình duyệt không hỗ trợ video.
      </video>
      {media.caption ? <figcaption className="mt-1 text-xs text-slate-500 dark:text-slate-400">{media.caption}</figcaption> : null}
    </figure>
  );
}

export interface ProductTourStepProps {
  step: ProductTourStepDefinition;
}

export function ProductTourStep({ step }: ProductTourStepProps) {
  return (
    <div className="space-y-3 px-4 py-4 text-sm text-slate-700 dark:text-slate-300">
      <p>{step.description}</p>
      <StepMedia media={step.media} />
    </div>
  );
}

/** Sheets fetched from public/prompts. scripts/check-prompts.mjs fails when this drifts from that directory. */
export const PUBLIC_PROMPT_PATHS: { readonly [id: string]: string } = {
  'border-beam': '/prompts/border-beam.md',
  'drag-drop-physics': '/prompts/drag-drop-physics.md',
  'glisse': '/prompts/glisse.md',
  'gooey': '/prompts/gooey.md',
  'image-generation-loader': '/prompts/image-generation-loader.md',
  'liquid-metal': '/prompts/liquid-metal.md',
  'open-bot-avatar': '/prompts/open-bot-avatar.md',
  'spacing-tuner': '/prompts/spacing-tuner.md',
  'stageshow': '/prompts/stageshow.md',
  'yogesh-orb-creator': '/prompts/yogesh-orb-creator.md',
  'yogesh-thinking-orbs': '/prompts/yogesh-thinking-orbs.md',
};

export function publicPromptPath(id: string): string | undefined {
  return Object.prototype.hasOwnProperty.call(PUBLIC_PROMPT_PATHS, id) ? PUBLIC_PROMPT_PATHS[id] : undefined;
}

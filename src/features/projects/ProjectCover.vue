<script lang="ts">
import blog from '../../assets/covers/blog-cat.webp?url';
import drive from '../../assets/covers/drive-cat.webp?url';
import gallery from '../../assets/covers/gallery-cat.webp?url';
import mail from '../../assets/covers/mail-cat.webp?url';
import type { ProjectPath } from '../../data/projects';

const covers: Record<ProjectPath, string> = { '/blog': blog, '/drive': drive, '/gallery': gallery, '/mail': mail };

// Keep the cat, props and contact shadows in the same coordinates when the card
// resizes or zooms. The drive keeps its original framing.
const staging: Partial<Record<ProjectPath, string>> = {
  '/blog': 'translate(0 -20)',
  '/gallery': 'translate(410 46) scale(-.8 .8)',
  '/mail': 'translate(17 16) scale(.93)',
};

// Windows in the original 500 × 500 artwork. Clip both the source and its
// destination so the laptop, folder and envelope stay in the foreground.
const windows: Record<ProjectPath, { motion: string; edge: string; backdrop?: string }[]> = {
  '/blog': [
    { motion: 'typing', edge: 'M108 80H414V284H350V340L268 336 250 300 108 294Z' },
    { motion: 'tail', edge: 'M350 284H442V354Q396 348 350 343Z' },
  ],
  '/gallery': [],
  '/drive': [
    {
      motion: 'peek',
      edge: 'M214 84H416V257H339L321 252Q314 216 287 233L278 231Q262 207 242 222L224 218H214Z',
      // Keep the original fur behind the paws as the head tilts.
      backdrop: 'M214 84H416V257H356L342 222 242 209 231 215H214Z',
    },
  ],
  '/mail': [
    { motion: 'letter', edge: 'M150 191L196 149 216 132Q247 111 268 125L301 150 346 190V210L250 277 150 209Z' },
  ],
};
</script>

<script setup lang="ts">
import { useId } from 'vue';

defineProps<{ path: ProjectPath; playing: boolean }>();
// A project can appear twice in the stack. Keep references local to this card.
const art = useId();
</script>

<template>
  <div class="cover" :data-cover="path" :class="{ playing }">
    <svg class="cover-art" viewBox="0 0 500 500" :preserveAspectRatio="path === '/drive' ? undefined : 'none'" focusable="false">
      <defs v-if="path === '/blog'">
        <linearGradient :id="`${art}-desk-fade`" gradientUnits="userSpaceOnUse" x1="0" y1="401" x2="0" y2="500">
          <stop stop-color="white" />
          <stop offset=".32" stop-color="white" stop-opacity=".85" />
          <stop offset=".73" stop-color="white" stop-opacity=".3" />
          <stop offset="1" stop-color="white" stop-opacity="0" />
        </linearGradient>
        <mask :id="`${art}-desk`" maskUnits="userSpaceOnUse" width="500" height="500" x="0" y="0">
          <rect width="500" height="500" :fill="`url(#${art}-desk-fade)`" />
        </mask>
      </defs>
      <image v-if="path === '/gallery' || path === '/mail'" :href="`/images/covers${path}.webp`" width="500" height="500" />
      <g :transform="staging[path]" :mask="path === '/blog' ? `url(#${art}-desk)` : undefined">
        <g :class="{ camera: path === '/gallery' }">
          <image :id="art" :href="covers[path]" width="500" height="500" />
          <g v-if="path === '/gallery'" class="flash">
            <circle cx="184" cy="279" r="58" fill="#fff7d5" opacity=".52" />
            <path fill="#fffef6" d="M181 219Q186 273 235 277Q187 280 181 332Q176 284 130 278Q177 271 181 219" />
          </g>
        </g>
        <g v-for="{ motion, edge, backdrop } in windows[path]" :key="motion">
          <clipPath :id="`${art}-${motion}`"><path :d="edge" /></clipPath>
          <path :d="backdrop ?? edge" fill="var(--backdrop, var(--paper-color))" />
          <g :clip-path="`url(#${art}-${motion})`">
            <use :href="`#${art}`" :class="motion" :clip-path="`url(#${art}-${motion})`" />
          </g>
        </g>
        <path v-if="path === '/mail'" class="heart" fill="none" stroke="#cd797e" stroke-width="5" stroke-linecap="round"
          d="M294 97C262 76 282 58 293 74C306 55 326 77 294 97Z" />
      </g>
      <!-- The desk is part of the blog illustration; put the cup on top of it. -->
      <image v-if="path === '/blog'" href="/images/covers/blog.webp" width="500" height="500" />
    </svg>
  </div>
</template>

<style scoped>
.cover {
  position: absolute;
  inset: 0;
  background-color: var(--paper-color);
}
[data-cover="/blog"] {
  --paper-color: #f2ede7;
  background-image: linear-gradient(var(--paper-color) 69%, #f1e7da);
}
[data-cover="/gallery"] {
  --paper-color: #ebf0ea;
}
[data-cover="/drive"] {
  --paper-color: #ebeff3;
}
[data-cover="/drive"]::before {
  content: '';
  position: absolute;
  inset: 0;
  background: url('/images/covers/drive.webp') center top / 100% 89% no-repeat;
  opacity: .47;
  mask-image: linear-gradient(#000 66%, transparent 91%);
}
[data-cover="/mail"] {
  --paper-color: #f2ebed;
  --backdrop: white;
}
.cover-art {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  scale: var(--cover-zoom, 1);
  transition: scale .45s ease-out;
}
[data-cover="/drive"] .cover-art {
  inset: 47% auto auto 50%;
  width: 93%;
  height: auto;
  translate: -50% -50%;
}
.flash, .heart { opacity: 0; }

@media (prefers-reduced-motion: no-preference) {
  .typing { animation-name: type; transform-origin: 242px 302px; }
  /* Extend the short outline behind the desk, then bend from the fixed base. */
  .tail { animation-name: wag; transform-origin: 380px 340px; translate: 0 8px; scale: 1 1.14; }
  .camera { animation-name: shutter; transform-origin: 257px 397px; }
  .flash { animation-name: glint; transform-origin: 184px 279px; }
  .peek { animation-name: peek; transform-origin: 342px 252px; }
  .letter { animation-name: deliver; transform-origin: 250px 272px; }
  .heart { animation-name: float; transform-origin: 294px 81px; }
  .playing { --motion: running; }
  .cover :is(use, .camera, .flash, .heart) {
    animation-duration: 4s;
    animation-timing-function: ease-in-out;
    animation-iteration-count: infinite;
    animation-play-state: var(--motion, paused);
  }
}
@keyframes type {
  0%, 8%, 16%, 24%, 32%, 40%, 58%, 66%, 74%, 82%, 100% { transform: none; }
  12%, 28%, 62%, 78% { transform: translateY(8px) rotate(-2deg) scaleY(.98); }
  20%, 36%, 70% { transform: translateY(9px) rotate(2.4deg) scaleY(.97); }
}
@keyframes wag {
  0%, 44%, 51%, 100% { transform: none; }
  13%, 66% { transform: skewX(14deg); }
  30%, 84% { transform: skewX(-10deg) scaleY(.96); }
}
@keyframes shutter {
  0%, 8%, 61%, 100% { transform: none; }
  25%, 30% { transform: rotate(-6deg) translateY(-5px); }
  33% { transform: rotate(-6deg) scaleY(.965); }
  37% { transform: rotate(-5deg) translateY(-9px); }
  44% { transform: rotate(-4deg); }
}
@keyframes glint {
  0%, 30%, 47%, 100% { opacity: 0; transform: scale(.3); }
  34% { opacity: 1; transform: scale(1.12); }
  39% { opacity: .68; transform: scale(.9); }
}
@keyframes peek {
  0%, 9%, 44%, 90%, 100% { transform: none; }
  24%, 31% { transform: translate(-2px, 2px) rotate(-15deg) scale(.96); }
  69%, 75% { transform: translateY(1px) rotate(-7deg); }
}
@keyframes deliver {
  0%, 7%, 42%, 100% { transform: none; }
  22%, 28% { transform: translateY(68px) rotate(-5deg); }
  38% { transform: translateY(-3px); }
  47% { transform: translateY(5px); }
  56% { transform: none; }
}
@keyframes float {
  0%, 36%, 80%, 100% { opacity: 0; transform: translate(-10px, 40px) scale(.3); }
  47% { opacity: .95; transform: rotate(12deg) scale(1.08); }
  60% { opacity: .85; transform: translate(10px, -20px) rotate(-7deg) scale(.9); }
  76% { opacity: 0; transform: translate(18px, -43px) rotate(12deg) scale(.6); }
}
</style>

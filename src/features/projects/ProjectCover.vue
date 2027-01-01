<script lang="ts">
import blog from '../../assets/covers/blog-cat.webp?url';
import drive from '../../assets/covers/drive-cat.webp?url';
import gallery from '../../assets/covers/gallery-cat.webp?url';
import mail from '../../assets/covers/mail-cat.webp?url';
import type { ProjectPath } from '../../data/projects';

const covers: Record<ProjectPath, string> = { '/blog': blog, '/drive': drive, '/gallery': gallery, '/mail': mail };

const windows: Record<ProjectPath, { motion: string; edge: string; backdrop?: string }[]> = {
  '/blog': [
    { motion: 'ear-left', edge: 'M188 100H285V158H188Z' },
    { motion: 'ear-right', edge: 'M288 132H383V168H288Z' },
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
    <svg class="cover-art" viewBox="0 0 500 500" :preserveAspectRatio="path === '/gallery' ? 'none' : undefined" focusable="false">
      <image v-if="path === '/gallery'" href="/images/covers/gallery.webp" width="500" height="500" />
      <g :transform="path === '/gallery' ? 'translate(410 46) scale(-.8 .8)' : undefined">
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
      <!-- The clock hangs above the blog illustration. -->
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
  --paper-color: #f6ecde;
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
  --paper-color: #f4e5e5;
  --backdrop: white;
  background-image: url('/images/covers/mail.webp');
  background-size: 100% 100%;
  background-repeat: no-repeat;
}
.cover-art {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  scale: var(--cover-zoom, 1);
  transition: scale .45s ease-out;
}
[data-cover="/blog"] .cover-art {
  inset: auto 0 0;
  height: auto;
  transform-origin: center bottom;
}
[data-cover="/drive"] .cover-art {
  inset: 47% auto auto 50%;
  width: 93%;
  height: auto;
  translate: -50% -50%;
}
[data-cover="/mail"] .cover-art {
  inset: 54% auto auto 50%;
  width: 103%;
  height: auto;
  translate: -50% -50%;
}
.flash, .heart { opacity: 0; }

@media (prefers-reduced-motion: no-preference) {
  .ear-left, .ear-right { animation-name: sway; }
  /* Each origin sits on the lower edge of its clip, anchoring the ear to the head. */
  .ear-left { transform-origin: 0 158px; --ear-bend: 7deg; animation-delay: -1s; }
  .ear-right { transform-origin: 0 168px; --ear-bend: -10deg; animation-delay: -.8s; }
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
@keyframes sway {
  0%, 100% { transform: skewX(var(--ear-bend)); }
  50% { transform: skewX(calc(-1 * var(--ear-bend))); }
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

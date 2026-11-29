<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import ButtonIcon from './ButtonIcon.vue';
import ButtonMagnet from './ButtonMagnet.vue';
import { BUTTON_ROTATE_SPRING, EASE_IN_OUT_CIRC, EASE_OUT_CUBIC, useButtonMotion } from '../lib/button-motion';
import { subscribeHomeIntro, type HomeIntroSnapshot } from '../lib/home-intro';
import { navigate } from 'astro:transitions/client';
import { useLanguage } from '../lib/language';
import { isAboutPath, isHomePath, localizedPath, type Language } from '../lib/locale';

const props = defineProps<{ isAboutPage: boolean; initialLanguage: Language }>();
const { language, t } = useLanguage(props.initialLanguage);
const about=ref(props.isAboutPage);
const returning=ref(false);
const open=ref(props.isAboutPage),renderContacts=ref(props.isAboutPage),mobile=ref(false);
const wrapper=ref<HTMLElement|null>(null);
const toggleRoute=ref<HTMLElement|null>(null);
const toggleButton=ref<HTMLElement|null>(null);
const introElement=ref<HTMLElement|null>(null);
const contactRow=ref<HTMLElement|null>(null),chatIcon=ref<HTMLElement|null>(null),closeIcon=ref<HTMLElement|null>(null),backIcon=ref<HTMLElement|null>(null);
const introOpacity = ref(props.isAboutPage ? 1 : 0);
const introY = ref(props.isAboutPage ? 0 : 28);
const toggleRotation = useButtonMotion(props.isAboutPage ? -90 : 0);
const initialChatStyle = props.isAboutPage ? 'transform:scale(.5);opacity:0' : 'transform:scale(1);opacity:1';
const initialBackStyle = props.isAboutPage ? 'transform:scale(1);opacity:1' : 'transform:scale(.5);opacity:0';
const initialContactsStyle = ref(props.isAboutPage ? 'opacity:1;translate:-5.8rem 0' : 'opacity:0;translate:0 0');
const initialToggleRouteStyle = props.isAboutPage ? 'translate:-5.8rem 0' : 'translate:0 0';
const toggleSurfaceStyle = ref(props.isAboutPage ? 'background-color:#000;border-radius:2.7rem' : 'background-color:#fff;border-radius:1.5rem');
const EMAIL_ADDRESS = 'atbspb@qq.com';
const COPIED_MESSAGE = '邮箱地址已复制';
const CONTACT_SPRING = { stiffness: 200, damping: 17 };
const CONTACT_LINKS = [
  { icon: 'email', href: 'mailto:' + EMAIL_ADDRESS },
  { icon: 'telegram', href: 'https://t.me/AMah1ru', name: 'Telegram' },
  { icon: 'bilibili', href: 'https://space.bilibili.com/zh-Hans/3493117248407854', name: '哔哩哔哩' },
] as const;
const contacts = computed(() => CONTACT_LINKS.map(contact => ({
  ...contact,
  name: contact.icon === 'email' ? t('发送邮件并复制地址') : t(contact.name),
})));
const itemMotion = CONTACT_LINKS.map(() => ({
  x: useButtonMotion(props.isAboutPage ? 0 : -10),
  rotate: useButtonMotion(props.isAboutPage ? 0 : 80),
  scale: useButtonMotion(props.isAboutPage ? 1 : .8),
  opacity: useButtonMotion(props.isAboutPage ? 1 : 0),
  blur: useButtonMotion(props.isAboutPage ? 0 : 2),
}));
let parent:HTMLElement|null=null,previousTranslate='',toggleGeneration=0,contactsGeneration=0,returnFrame=0;
let activeRowAnimation:Animation|undefined;
let rowShiftTarget:number|undefined;
let rowTranslateX = 0;
const elementAnimations=new Map<HTMLElement,Map<string,{target:string;duration:number;easing:string;animation?:Animation}>>();
let introAnimation:Animation|undefined;
let stopIntro=()=>{};
let lastIntroVisible:boolean|undefined;
const copyStatus = ref('');
const copyStatusMounted = ref(false);
let copyStatusTimer = 0;
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const rootSize=()=>Number.parseFloat(getComputedStyle(document.documentElement).fontSize)||10;
const itemStyle=(index:number)=>{
  const item=itemMotion[index];
  return {transform:'translateX('+item.x.value.value+'px) scale('+item.scale.value.value+') rotateY('+item.rotate.value.value+'deg)',opacity:Math.max(0,Math.min(1,item.opacity.value.value)),filter:'blur('+Math.max(0,item.blur.value.value)+'px)'};
};
// Match the reference: both directions animate toward their new target from
// the current value. Repeated route lifecycle events do not restart a track.
const animateElement=(node:HTMLElement|null,property:'transform'|'opacity'|'translate'|'backgroundColor'|'borderRadius',target:string,duration:number,easing=EASE_OUT_CUBIC)=>{
  if(!node)return;
  let tracks=elementAnimations.get(node);
  if(!tracks){tracks=new Map();elementAnimations.set(node,tracks);}
  const previous=tracks.get(property);
  if(previous?.target===target&&previous.duration===duration&&previous.easing===easing)return previous.animation;
  const from=getComputedStyle(node)[property];
  previous?.animation?.cancel();
  node.style[property]=target;
  const track:{target:string;duration:number;easing:string;animation?:Animation}={target,duration,easing};
  tracks.set(property,track);
  if(reduced()||from===target)return;
  const animation=node.animate([{[property]:from},{[property]:target}],{duration,easing,fill:'both'});
  track.animation=animation;
  animation.onfinish=()=>{
    if(tracks?.get(property)!==track)return;
    track.animation=undefined;animation.cancel();
  };
  return animation;
};
const animateToggleIcon=(node:HTMLElement|null,visible:boolean)=>{
  animateElement(node,'transform','scale('+(visible?1:.5)+')',250);
  animateElement(node,'opacity',visible?'1':'0',250);
};
const updateToggleSurface=()=>{
  const active=open.value||about.value;
  // Astro moves the persisted button between documents. Own these tracks with
  // WAAPI so swapping the page cannot finish its CSS transitions early.
  animateElement(toggleButton.value,'backgroundColor',active?'#000':'#fff',300,EASE_IN_OUT_CIRC);
  animateElement(toggleButton.value,'borderRadius',active?'2.7rem':'1.5rem',280,EASE_IN_OUT_CIRC);
  toggleSurfaceStyle.value=active?'background-color:#000;border-radius:2.7rem':'background-color:#fff;border-radius:1.5rem';
};
const resetContacts=()=>{
  itemMotion.forEach(item=>{
    item.x.motion.set(-10);item.opacity.motion.set(0);
    item.rotate.motion.set(mobile.value?0:80);
    item.scale.motion.set(mobile.value?1:.8);
    item.blur.motion.set(mobile.value?0:2);
  });
};
const animateContacts=(visible:boolean)=>{
  const node=contactRow.value;
  if(!node)return;
  const generation=++contactsGeneration;
  const animations=[
    animateElement(node,'opacity',visible?'1':'0',300,'ease-out'),
    animateElement(node,'translate',(visible&&about.value?-5.8*rootSize():0)+'px 0',visible?450:250),
  ].filter((animation):animation is Animation=>!!animation);
  const tracks=itemMotion.flatMap((item,index)=>{
    const delay=(visible?index:itemMotion.length-1-index)*.05;
    const axes=[{axis:item.x,target:visible?0:-10,delay},{axis:item.opacity,target:visible?1:0,delay}];
    if(mobile.value){item.rotate.motion.set(0);item.scale.motion.set(1);item.blur.motion.set(0);}
    else axes.push({axis:item.rotate,target:visible?0:80,delay},{axis:item.scale,target:visible?1:.8,delay},{axis:item.blur,target:visible?0:2,delay});
    return axes;
  });
  let pending=tracks.length+animations.length;
  const settled=()=>{
    if(--pending||generation!==contactsGeneration||visible||open.value)return;
    renderContacts.value=false;
    void nextTick(()=>{
      if(generation!==contactsGeneration||open.value)return;
      elementAnimations.forEach((entries,element)=>{
        if(element===node||node.contains(element)){entries.forEach(track=>track.animation?.cancel());elementAnimations.delete(element);}
      });
    });
  };
  animations.forEach(animation=>{void animation.finished.then(settled,settled);});
  tracks.forEach(({axis,target,delay})=>{
    axis.motion.spring(target,CONTACT_SPRING,delay,settled);
  });
};
const updateRowShift=()=>{
  const shift=mobile.value?(about.value?-5.8*rootSize():open.value?-8.7*rootSize():0):0;
  if(rowShiftTarget===shift)return;
  rowShiftTarget=shift;
  const current=parent?getComputedStyle(parent).translate.split(' ')[0]:'0';
  const parsed=Number.parseFloat(current);
  const start=Number.isFinite(parsed)?parsed:rowTranslateX;
  activeRowAnimation?.cancel();
  activeRowAnimation=undefined;
  if(reduced()){rowTranslateX=shift;parent?.style.setProperty('translate',shift+'px 0');return;}
  if(parent){
    const target=parent;
    const animation=target.animate([{translate:start+'px 0'},{translate:shift+'px 0'}],{duration:450,easing:EASE_OUT_CUBIC,fill:'both'});
    activeRowAnimation=animation;
    animation.onfinish=()=>{
      if(activeRowAnimation!==animation||parent!==target)return;
      rowTranslateX=shift;target.style.setProperty('translate',shift+'px 0');
      activeRowAnimation=undefined;animation.cancel();
    };
  }
};
const updateModeIcons=()=>{
  animateToggleIcon(chatIcon.value,!open.value&&!about.value&&!returning.value);
  animateToggleIcon(closeIcon.value,open.value&&!about.value&&!returning.value);
  animateToggleIcon(backIcon.value,about.value||returning.value);
};
watch([about,open,returning],async([,value],[,wasOpen])=>{
  const generation=++toggleGeneration;
  updateModeIcons();
  updateToggleSurface();
  if(value!==wasOpen)toggleRotation.motion.spring(value?-90:0,BUTTON_ROTATE_SPRING);
  animateElement(toggleRoute.value,'translate',(about.value?-5.8*rootSize():0)+'px 0',450);
  updateRowShift();
  if(value===wasOpen){
    animateElement(contactRow.value,'translate',(value&&about.value?-5.8*rootSize():0)+'px 0',value?450:250);
    return;
  }
  if(value){
    if(!renderContacts.value){
      resetContacts();initialContactsStyle.value='opacity:0;translate:0 0';
      renderContacts.value=true;
    }
    await nextTick();
    if(generation!==toggleGeneration)return;
  }
  animateContacts(value);
});
const resize=()=>{
  const wasMobile=mobile.value;mobile.value=window.innerWidth<=768;
  updateRowShift();
  const row=contactRow.value;
  animateElement(toggleRoute.value,'translate',(about.value?-5.8*rootSize():0)+'px 0',450);
  animateElement(row,'translate',(open.value&&about.value?-5.8*rootSize():0)+'px 0',open.value?450:250);
  if(wasMobile!==mobile.value&&row)animateContacts(open.value);
};
const syncHomeIntro=(snapshot:HomeIntroSnapshot)=>{
  const visible=!snapshot.playing||snapshot.stage>=2;
  if(visible===lastIntroVisible)return;
  lastIntroVisible=visible;
  const targetOpacity=visible?1:0,targetY=visible?0:28;
  const node=introElement.value;
  introAnimation?.cancel();
  if(!node){introOpacity.value=targetOpacity;introY.value=targetY;return;}
  if(reduced()){introOpacity.value=targetOpacity;introY.value=targetY;return;}
  const delay=visible&&snapshot.playing?80:0;
  const animation=node.animate([{opacity:introOpacity.value,transform:'translateY('+introY.value+'px)'},{opacity:targetOpacity,transform:'translateY('+targetY+'px)'}],{duration:visible&&snapshot.playing?720:0,delay,easing:'cubic-bezier(.32,0,0,1)',fill:'both'});
  introAnimation=animation;
  animation.onfinish=()=>{introOpacity.value=targetOpacity;introY.value=targetY;animation.cancel();};
};
async function copyEmailAddress() {
  let copied = false;
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(EMAIL_ADDRESS);
      copied = true;
    } catch {}
  }
  if (!wrapper.value) return;

  if (!copied) {
    const previousFocus = document.activeElement;
    const input = document.createElement('textarea');
    input.value = EMAIL_ADDRESS;
    input.readOnly = true;
    input.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.append(input);
    try {
      input.select();
      copied = document.execCommand('copy');
    } catch {} finally {
      input.remove();
      if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true });
    }
  }

  copyStatus.value = copied ? COPIED_MESSAGE : `${t('请手动复制邮箱地址')} ${EMAIL_ADDRESS}`;
  window.clearTimeout(copyStatusTimer);
  copyStatusTimer = window.setTimeout(() => { copyStatus.value = ''; }, 4000);
}

const refreshParent=()=>{
  const next=wrapper.value?.closest<HTMLElement>('.author-actions')??wrapper.value?.closest<HTMLElement>('.intro-actions')??wrapper.value?.parentElement??null;
  if(next===parent)return;
  activeRowAnimation?.cancel();activeRowAnimation=undefined;
  rowShiftTarget=undefined;
  parent=next;previousTranslate=parent?.style.translate??'';
};
const setRoute=(pathname:string)=>{
  const nextAbout=isAboutPath(pathname);
  if(nextAbout===about.value)return;
  cancelAnimationFrame(returnFrame);returnFrame=0;
  if(nextAbout){about.value=true;returning.value=false;open.value=true;return;}
  about.value=false;returning.value=true;
};
const releaseReturn=()=>{
  if(!returning.value||returnFrame||!isHomePath(location.pathname))return;
  returnFrame=requestAnimationFrame(()=>{
    returnFrame=0;
    if(about.value||!isHomePath(location.pathname))return;
    returning.value=false;open.value=false;
  });
};
const routeTarget=(event:Event)=>{
  const pathname=(event as CustomEvent<{pathname?:string}>).detail?.pathname;
  if(typeof pathname!=='string')return;
  refreshParent();setRoute(pathname);
};
const syncRoute=()=>{
  refreshParent();setRoute(location.pathname);
  releaseReturn();
  updateRowShift();
};
const toggle=()=>{
  if(about.value){void navigate(localizedPath('/', language.value));return;}
  open.value=!open.value;
};
const keydown=(event:KeyboardEvent)=>{
  if(event.key!=='Escape')return;
  if(about.value){void navigate(localizedPath('/', language.value));return;}
  if(open.value)open.value=false;
};
onMounted(()=>{
  copyStatusMounted.value = true;
  refreshParent();
  resize();window.addEventListener('resize',resize);
  syncRoute();
  updateModeIcons();
  updateToggleSurface();
  animateElement(toggleRoute.value,'translate',(about.value?-5.8*rootSize():0)+'px 0',450);
  window.addEventListener('gabriel:author-route',routeTarget);
  window.addEventListener('keydown',keydown);
  document.addEventListener('astro:page-load',syncRoute);
  document.addEventListener('astro:after-swap',syncRoute);
  stopIntro=subscribeHomeIntro((snapshot)=>{void nextTick(()=>syncHomeIntro(snapshot));});
});
onUnmounted(()=>{
  stopIntro();introAnimation?.cancel();
  window.clearTimeout(copyStatusTimer);
  elementAnimations.forEach(tracks=>tracks.forEach(track=>track.animation?.cancel()));elementAnimations.clear();
  cancelAnimationFrame(returnFrame);
  window.removeEventListener('resize',resize);activeRowAnimation?.cancel();
  window.removeEventListener('gabriel:author-route',routeTarget);
  window.removeEventListener('keydown',keydown);
  document.removeEventListener('astro:page-load',syncRoute);
  document.removeEventListener('astro:after-swap',syncRoute);
  if(parent)parent.style.translate=previousTranslate;
});
</script>

<template>
  <div ref="wrapper" class="source-social">
    <div ref="toggleRoute" class="source-social-toggle-route" :style="initialToggleRouteStyle">
    <div ref="introElement" class="source-social-intro" :style="{opacity:introOpacity,transform:'translateY('+introY+'px)'}">
      <ButtonMagnet>
        <button ref="toggleButton" class="social-button source-social-toggle" :class="{'source-social-open':open||about}" type="button" :style="[toggleSurfaceStyle,{transform:'rotate('+toggleRotation.value.value+'deg)'}]" :aria-expanded="about?undefined:open" :aria-label="t(about?'返回主页':open?'收起社交链接':'展开社交链接')" @click="toggle">
          <span class="source-social-icon-mask" aria-hidden="true">
            <span ref="chatIcon" class="source-social-toggle-icon" :style="initialChatStyle"><ButtonIcon name="chat" color="#1a1a1a" /></span>
            <span ref="closeIcon" class="source-social-toggle-icon" style="transform:scale(.5);opacity:0"><ButtonIcon name="close" color="#fff" /></span>
            <span ref="backIcon" class="source-social-toggle-icon" :style="initialBackStyle"><span style="display:inline-flex;transform:rotate(90deg)"><ButtonIcon name="back" color="#f6f6f6" /></span></span>
          </span>
        </button>
      </ButtonMagnet>
    </div>
    </div>
    <div v-if="renderContacts" ref="contactRow" class="source-social-links" :class="{'source-social-links-open':open}" :aria-hidden="!open" :style="initialContactsStyle">
      <div v-for="(contact,index) in contacts" :key="contact.icon" class="source-contact-slot">
        <ButtonMagnet>
          <a class="social-button source-contact" :style="itemStyle(index)" :href="contact.href" :aria-label="contact.name" :title="contact.icon === 'email' ? EMAIL_ADDRESS : contact.name" :tabindex="open?0:-1" :target="contact.icon==='email'?undefined:'_blank'" :rel="contact.icon==='email'?undefined:'noreferrer'" @click="contact.icon === 'email' && copyEmailAddress()"><ButtonIcon :name="contact.icon" /></a>
        </ButtonMagnet>
      </div>
    </div>
    <Teleport v-if="copyStatusMounted" to="body">
      <div class="source-copy-notice" role="status" aria-atomic="true">
        <Transition name="copy-notice">
          <p v-if="copyStatus" :lang="copyStatus === COPIED_MESSAGE ? 'zh-CN' : undefined">{{ copyStatus }}</p>
        </Transition>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.source-social {position:relative;width:5.4rem;height:5.4rem;flex-shrink:0;}
.source-social-toggle-route {position:relative;width:5.4rem;height:5.4rem;will-change:translate;}
.source-social-intro {position:relative;width:5.4rem;height:5.4rem;will-change:transform,opacity;}
.source-social .social-button {position:relative;display:flex;align-items:center;justify-content:center;flex-shrink:0;width:5.4rem;height:5.4rem;min-width:5.4rem;padding:2rem;border:0;border-radius:1.5rem;background:#fff;color:#1a1a1a;font:inherit;line-height:1;cursor:pointer;scale:1;transition:scale .3s cubic-bezier(.075,.82,.165,1);}
.source-social .social-button:hover {transform:none;}
.source-social .source-social-toggle {will-change:transform;}
.source-social .source-social-open {background:#000;color:#fff;border-radius:2.7rem;}
.source-social-icon-mask {position:relative;width:2rem;height:2rem;overflow:hidden;}
.source-social-toggle-icon {position:absolute;inset:0;display:flex;align-items:center;justify-content:center;will-change:transform,opacity;}
.source-social-links {position:absolute;left:100%;top:0;display:flex;gap:.4rem;margin-left:.4rem;pointer-events:none;will-change:opacity;}
.source-social-links-open {pointer-events:auto;}
.source-contact-slot {position:relative;}
.source-contact {transform-origin:50% 50%;will-change:transform,opacity,filter;}
.source-copy-notice {
  position: fixed;
  inset-inline: 16px;
  inset-block-end: max(24px, calc(env(safe-area-inset-bottom) + 12px));
  z-index: 100;
  color: #595959;
  font-size: 13px;
  line-height: 1.5;
  text-align: center;
  pointer-events: none;
}
.source-copy-notice p { margin: 0; }
.copy-notice-enter-active, .copy-notice-leave-active { transition: opacity 180ms ease; }
.copy-notice-enter-from, .copy-notice-leave-to { opacity: 0; }
@media (max-width: 768px) {
  .source-copy-notice { inset-block-end: calc(max(20px, 4rem, env(safe-area-inset-bottom)) + 5.4rem + 12px); }
}
@media (prefers-reduced-motion: reduce) {
  .copy-notice-enter-active, .copy-notice-leave-active { transition: none; }
}
@media (hover:hover) {.source-social .social-button:hover {scale:1.037;}}
.source-social .social-button:active {scale:.97;}
.source-social .social-button:focus-visible {outline:2px solid #1a1a1a;outline-offset:2px;}
@media (prefers-reduced-motion:reduce) {.source-social,.source-social .social-button {transition:none;}}
</style>

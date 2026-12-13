<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { Archive, ArrowLeft, ChevronDown, FilePenLine, Inbox, Mail, MailOpen, Reply, Search, Send, Star, Tag, Trash2 } from '@lucide/vue';
import type { Sample } from '../data/demo-mail';
import { demoMode, sectionApi, usePageData, type MailItem, type MailPatch } from '../lib/section-api';
import RequestState from './RequestState.vue';
import SectionHeading from './SectionHeading.vue';
import { useLanguage } from '../lib/language';
import type { Language } from '../lib/locale';

const props = defineProps<{ initialLanguage: Language; sample?: Sample[] }>();
const { language, t } = useLanguage(props.initialLanguage);
const folders = [
  { name: '收件箱', icon: Inbox },
  { name: '星标邮件', icon: Star },
  { name: '草稿箱', icon: FilePenLine },
  { name: '已归档', icon: Archive },
  { name: '已删除', icon: Trash2 },
] as const;
type Message = MailItem & { reply: string; sample?: Sample };
const { data, error, reload } = usePageData<Message[]>(
  props.sample?.map((item, index) => ({
    ...item, ...item[language.value], sample: item, id: `demo-${index}`, unread: !!item.unread, starred: !!item.starred,
    folder: 'inbox', draft: '', reply: '',
  })),
  async signal => (await sectionApi.mail(signal)).map(item => ({ ...item, reply: item.draft })),
);
const messages = computed(() => data.value ?? []);
const mailboxName = computed(() => t(demoMode ? '演示邮箱' : '私人邮箱'));
const folder = ref('收件箱');
const query = ref('');
const unread = ref(false);
const selected = ref<Message | undefined>(messages.value[0]);
const reading = ref(false);
const replyBox = ref<HTMLTextAreaElement>();
const list = ref<HTMLElement>();
const back = ref<HTMLButtonElement>();
const busy = ref(false);
const feedback = ref('');
const controller = new AbortController();
onBeforeUnmount(() => controller.abort());

function text(message: Message) {
  return message.sample?.[language.value] ?? message;
}

const mailbox = computed(() => {
  const groups = new Map<string, Message[]>();
  const labels = new Set<string>();
  let unreadCount = 0;
  function add(name: string, message: Message) {
    const group = groups.get(name);
    if (group) group.push(message);
    else groups.set(name, [message]);
  }
  for (const message of messages.value) {
    if (message.label) labels.add(message.label);
    if (message.folder === 'trash') {
      add('已删除', message);
      continue;
    }
    if (message.folder === 'inbox' && message.unread) unreadCount++;
    add(message.folder === 'inbox' ? '收件箱' : '已归档', message);
    if (message.starred) add('星标邮件', message);
    if (message.draft) add('草稿箱', message);
    if (message.label) add(`tag:${message.label}`, message);
  }
  return { groups, labels, unreadCount };
});

function count(name: string) {
  return name === '收件箱' ? mailbox.value.unreadCount : mailbox.value.groups.get(name)?.length ?? 0;
}

const currentMessages = computed(() => mailbox.value.groups.get(folder.value) ?? []);
const filtered = computed(() => {
  const search = query.value.trim().toLowerCase();
  if (!unread.value && !search) return currentMessages.value;
  return currentMessages.value.filter(message => {
    // Keep the open message in place until the reader moves on to another one.
    if (unread.value && !message.unread && selected.value !== message) return false;
    if (!search) return true;
    const { subject, body } = text(message);
    return [message.sender, message.address, subject, body, message.draft].some(value => value.toLowerCase().includes(search));
  });
});

watch(folder, () => {
  query.value = '';
  unread.value = false;
});
watch([folder, query, unread], () => {
  reading.value = false;
  selected.value = undefined;
  list.value?.scrollTo(0, 0);
});

async function open(message: Message) {
  selected.value = message;
  feedback.value = '';
  if (message.unread) void update(message, { unread: false });
  reading.value = true;
  await nextTick();
  back.value?.focus({ preventScroll: true });
}

async function returnToList() {
  reading.value = false;
  await nextTick();
  list.value?.querySelector<HTMLButtonElement>('[aria-current=true]')?.focus({ preventScroll: true });
}

async function update(message: Message, change: MailPatch | { text: string }) {
  if (busy.value) return;
  busy.value = true;
  feedback.value = '';
  try {
    if ('text' in change) {
      await sectionApi.reply(message.id, change.text, controller.signal);
      message.reply = message.draft = '';
      feedback.value = '回复已发送';
    } else {
      await sectionApi.updateMail(message.id, change, controller.signal);
      Object.assign(message, change);
      if (change.draft === '') message.reply = '';
    }
    if (selected.value === message && !currentMessages.value.includes(message)) {
      selected.value = undefined;
      reading.value = false;
    }
  } catch {
    feedback.value = '操作失败，请重试';
  } finally {
    busy.value = false;
  }
}

const dateFormat = computed(() => new Intl.DateTimeFormat(language.value, { month: 'short', day: 'numeric' }));
const starLabel = computed(() => t(selected.value?.starred ? '取消星标' : '添加星标'));
const readLabel = computed(() => t(selected.value?.unread ? '标为已读' : '标为未读'));
</script>

<template>
  <RequestState v-if="!data" :language="language" :error="error" @retry="reload" />
  <div v-else class="mailbox" :class="{ reading: reading && selected }" :aria-busy="busy" @keydown.esc="returnToList">
    <SectionHeading class="mail-heading" title="邮箱" :language="language" :count="filtered.length">
      <Mail :size="16" />{{ mailboxName }}
    </SectionHeading>
    <aside>
      <div class="folder-heading">{{ t('文件夹') }}</div>
      <div class="folders" role="group" :aria-label="t('文件夹')">
        <button v-for="item in folders" :key="item.name" :aria-pressed="folder === item.name" @click="folder = item.name">
          <component :is="item.icon" :size="16" />{{ t(item.name) }}<span>{{ count(item.name) || '' }}</span>
        </button>
      </div>
      <div v-if="mailbox.labels.size" class="folders" role="group" :aria-label="t('标签')">
        <button v-for="label in mailbox.labels" :key="label" :aria-pressed="folder === `tag:${label}`" @click="folder = `tag:${label}`">
          <Tag :size="15" />{{ t(label) }}<span>{{ count(`tag:${label}`) }}</span>
        </button>
      </div>
    </aside>

    <section class="message-list">
      <div class="list-heading">
        <h2 class="folder-name">
          {{ t(folder.replace(/^tag:/, '')) }}<ChevronDown class="compact" :size="16" />
          <select v-model="folder" class="compact" :aria-label="t('文件夹')">
            <option v-for="item in folders" :key="item.name" :value="item.name">{{ t(item.name) }} {{ count(item.name) || '' }}</option>
            <optgroup v-if="mailbox.labels.size" :label="t('标签')">
              <option v-for="label in mailbox.labels" :key="label" :value="`tag:${label}`">{{ t(label) }} {{ count(`tag:${label}`) }}</option>
            </optgroup>
          </select>
        </h2>
        <div class="section-tabs modes">
          <button :aria-pressed="!unread" @click="unread = false">{{ t('全部') }}</button>
          <button :aria-pressed="unread" @click="unread = true">{{ t('未读') }}</button>
        </div>
      </div>
      <div class="search-bar">
        <label><Search :size="16" /><input v-model="query" type="search" :aria-label="t('搜索邮件')" :placeholder="t('搜索邮件')" /></label>
      </div>
      <div :key="`${folder}-${unread}`" ref="list" class="results filter-fade">
        <button v-for="message in filtered" :key="message.id" class="message" :aria-current="selected === message" :disabled="busy" @click="open(message)">
          <span class="byline">
            <b>{{ message.sender }}</b>
            <i v-if="message.unread" :aria-label="t('未读')" role="img" />
            <Star v-if="message.starred" fill="currentColor" :size="12" :aria-label="t('星标邮件')" />
            <time :datetime="message.date">{{ dateFormat.format(new Date(message.date)) }}</time>
          </span>
          <span>{{ text(message).subject }}</span>
          <span class="excerpt">{{ folder === '草稿箱' ? message.draft : text(message).body }}</span>
          <span v-if="message.label" class="tag"><Tag :size="12" />{{ t(message.label) }}</span>
        </button>
        <p v-if="!filtered.length" class="empty" role="status">{{ t(query.trim() ? '没有匹配的邮件' : '暂无邮件') }}</p>
      </div>
    </section>

    <section class="reader">
      <template v-if="selected">
        <div class="toolbar">
          <button ref="back" class="tool back" :title="t('返回列表')" :aria-label="t('返回列表')" @click="returnToList"><ArrowLeft :size="17" /></button>
          <button v-if="selected.folder === 'inbox'" class="tool" :disabled="busy" :title="t('归档')" :aria-label="t('归档')" @click="update(selected, { folder: 'archive' })"><Archive :size="17" /></button>
          <button v-else class="tool" :disabled="busy" :title="t('移到收件箱')" :aria-label="t('移到收件箱')" @click="update(selected, { folder: 'inbox' })"><Inbox :size="17" /></button>
          <button v-if="selected.folder !== 'trash'" class="tool" :disabled="busy" :title="t('删除')" :aria-label="t('删除')" @click="update(selected, { folder: 'trash' })"><Trash2 :size="17" /></button>
          <button class="tool" :disabled="busy" :title="readLabel" :aria-label="readLabel" @click="update(selected, { unread: !selected.unread })"><component :is="selected.unread ? MailOpen : Mail" :size="17" /></button>
          <button class="tool" :disabled="busy" :title="starLabel" :aria-label="starLabel" @click="update(selected, { starred: !selected.starred })"><Star :size="17" :fill="selected.starred ? 'currentColor' : 'none'" /></button>
          <button v-if="selected.folder !== 'trash'" class="tool reply" :title="t('回复')" :aria-label="t('回复')" @click="replyBox?.focus()"><Reply :size="17" /></button>
        </div>
        <p v-if="feedback" role="status" class="feedback">{{ t(feedback) }}</p>
        <article :key="selected.id" class="section-reveal">
          <header>
            <span class="avatar">{{ selected.sender.split(' ').slice(0, 2).map(word => word[0]).join('') }}</span>
            <div><b>{{ selected.sender }}</b><small>{{ selected.address }}</small></div>
            <time :datetime="selected.date">{{ dateFormat.format(new Date(selected.date)) }} · {{ selected.date.slice(11) }}</time>
          </header>
          <h2>{{ text(selected).subject }}</h2>
          <p>{{ text(selected).body }}</p>
        </article>
        <form v-if="selected.folder !== 'trash'" @submit.prevent="update(selected, { draft: selected.reply })">
          <textarea ref="replyBox" v-model="selected.reply" :readonly="busy" :aria-label="t('回复')" :placeholder="`${t('回复')} ${selected.sender}…`" rows="3" @input="feedback = ''" />
          <div class="draft-actions">
            <small role="status">{{ selected.draft && selected.draft === selected.reply ? t(demoMode ? '已存为本页草稿' : '草稿已保存') : demoMode ? t('仅本页有效') : '' }}</small>
            <button v-if="selected.reply || selected.draft" type="button" class="tool" :disabled="busy" :title="t('丢弃草稿')" :aria-label="t('丢弃草稿')" @click="update(selected, { draft: '' })"><Trash2 :size="16" /></button>
            <button :class="demoMode ? 'save' : 'tool'" :aria-label="t('保存草稿')" :title="t('保存草稿')" :disabled="busy || !selected.reply.trim() || selected.reply === selected.draft"><FilePenLine :size="15" />{{ demoMode ? t('保存草稿') : '' }}</button>
            <button v-if="!demoMode" type="button" class="save" :disabled="busy || !selected.reply.trim()" @click="update(selected, { text: selected.reply })"><Send :size="15" />{{ t('发送') }}</button>
          </div>
        </form>
      </template>
      <p v-else class="empty"><MailOpen :size="26" />{{ t('选择一封邮件') }}</p>
    </section>
  </div>
</template>

<style scoped src="../styles/mailbox.css"></style>

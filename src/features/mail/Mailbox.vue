<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Archive, ArrowLeft, ChevronDown, FilePenLine, Inbox, Mail, MailOpen, RefreshCw, Reply, Search, Send, Star, Tag, Trash2, X } from '@lucide/vue';
import { PROJECT } from '../../data/projects';
import { api, errorLabel, useResource, type MailItem, type MailPatch } from '../../lib/api';
import RequestState from '../../components/RequestState.vue';
import SectionHeading from '../../components/SectionHeading.vue';
import { useLocale } from '../../lib/i18n';
import type { Locale } from '../../navigation/paths';

const props = defineProps<{ initialLocale: Locale }>();
const { locale, t } = useLocale(props.initialLocale);
const FOLDERS = [
  { id: 'inbox', label: '收件箱', icon: Inbox },
  { id: 'starred', label: '星标邮件', icon: Star },
  { id: 'drafts', label: '草稿箱', icon: FilePenLine },
  { id: 'archive', label: '已归档', icon: Archive },
  { id: 'trash', label: '已删除', icon: Trash2 },
] as const;
type FolderId = (typeof FOLDERS)[number]['id'] | `tag:${string}`;
type Message = MailItem & { reply: string };
const { data, error, reload } = useResource<Message[]>(
  async signal => (await api.mail(signal)).map(item => ({ ...item, reply: item.draft })),
);
const folder = ref<FolderId>('inbox');
const folderLabel = computed(() => {
  const id = folder.value;
  const choice = FOLDERS.find(item => item.id === id);
  return choice ? t(choice.label) : id.slice(4);
});
const query = ref('');
const unread = ref(false);
const selected = ref<Message>();
const reading = ref(false);
const replyBox = ref<HTMLTextAreaElement>();
const list = ref<HTMLElement>();
const back = ref<HTMLButtonElement>();
const busy = ref(false);
const feedback = ref('');
const isRefreshing = ref(false), isLoadingBody = ref(false), bodyError = ref('');
const isBusy = computed(() => busy.value || isRefreshing.value);
const canSend = ref<boolean>(), composer = ref<HTMLDialogElement>();
const sending = ref(false), composeError = ref(''), composeStatus = ref('');
const compose = ref({ to: '', subject: '', text: '' });
const controller = new AbortController();
let reader: AbortController | undefined;
async function loadSendSettings() {
  try { canSend.value = (await api.mailSettings(controller.signal)).canSend; }
  catch { /* Older backends only provide replies; do not advertise composing there. */ }
}
onMounted(loadSendSettings);
onBeforeUnmount(() => { controller.abort(); reader?.abort(); });

const mailbox = computed(() => {
  const groups = new Map<FolderId, Message[]>();
  const labels = new Set<string>();
  let unreadCount = 0;
  function add(name: FolderId, message: Message) {
    const group = groups.get(name);
    if (group) group.push(message);
    else groups.set(name, [message]);
  }
  for (const message of data.value ?? []) {
    if (message.label) labels.add(message.label);
    if (message.folder === 'trash') {
      add('trash', message);
      continue;
    }
    if (message.folder === 'inbox' && message.unread) unreadCount++;
    add(message.folder, message);
    if (message.starred) add('starred', message);
    if (message.draft) add('drafts', message);
    if (message.label) add(`tag:${message.label}`, message);
  }
  return { groups, labels, unreadCount };
});

function count(name: FolderId) {
  return name === 'inbox' ? mailbox.value.unreadCount : mailbox.value.groups.get(name)?.length ?? 0;
}

const currentMessages = computed(() => mailbox.value.groups.get(folder.value) ?? []);
const filtered = computed(() => {
  const search = query.value.trim().toLowerCase();
  if (!unread.value && !search) return currentMessages.value;
  return currentMessages.value.filter(message => {
    // Keep the open message in place until the reader moves on to another one.
    if (unread.value && !message.unread && selected.value !== message) return false;
    if (!search) return true;
    return [message.sender, message.address, message.subject, message.body, message.draft].some(value => value.toLowerCase().includes(search));
  });
});

watch(folder, () => {
  query.value = '';
  unread.value = false;
});
watch([folder, query, unread], () => {
  stopReading();
  reading.value = false;
  selected.value = undefined;
  list.value?.scrollTo(0, 0);
});

function stopReading() {
  reader?.abort();
  isLoadingBody.value = false;
}

async function open(message: Message) {
  if (isBusy.value) return;
  stopReading();
  selected.value = message;
  bodyError.value = feedback.value = '';
  reading.value = true;
  void read(message);
  await nextTick();
  back.value?.focus({ preventScroll: true });
}

async function read(message: Message) {
  if (isRefreshing.value) return;
  if (message.bodyPending) {
    reader?.abort();
    const { signal } = reader = new AbortController();
    isLoadingBody.value = true;
    bodyError.value = '';
    try {
      const body = await api.readMail(message.id, signal);
      if (signal.aborted) return;
      message.body = body;
      message.bodyPending = false;
    } catch {
      if (!signal.aborted) bodyError.value = '无法读取邮件正文';
      return;
    } finally { if (!signal.aborted) isLoadingBody.value = false; }
  }
  if (selected.value === message && message.unread) void update(message, { unread: false });
}

async function refresh() {
  if (isBusy.value || isLoadingBody.value) return;
  isRefreshing.value = true;
  try {
    await Promise.all([reload(), loadSendSettings()]);
    const old = selected.value;
    const current = data.value?.find(message => message.id === old?.id);
    if (old && current) {
      if (!old.bodyPending) { current.body = old.body; current.bodyPending = false; }
      if (old.reply !== old.draft) current.reply = old.reply;
      selected.value = current;
    } else if (old) {
      stopReading();
      selected.value = undefined;
      reading.value = false;
    }
  } finally { isRefreshing.value = false; }
}

const sendErrors = { 400: '请检查邮件内容', 404: '邮件已移动，请刷新列表', 503: '尚未配置发信服务' };

function sendError(cause: unknown) {
  return errorLabel(cause, '发送结果未确认，请先到邮箱检查再重试', sendErrors);
}

async function sendNew() {
  if (!canSend.value || sending.value) return;
  sending.value = true;
  composeError.value = composeStatus.value = '';
  try {
    await api.sendMail(compose.value, controller.signal);
    compose.value = { to: '', subject: '', text: '' };
    composer.value?.close();
    composeStatus.value = '邮件已发送';
  } catch (err) {
    if (!controller.signal.aborted) composeError.value = sendError(err);
  } finally { sending.value = false; }
}

async function returnToList() {
  reading.value = false;
  await nextTick();
  list.value?.querySelector<HTMLButtonElement>('[aria-current=true]')?.focus({ preventScroll: true });
}

async function update(message: Message, change: MailPatch | { text: string }) {
  if (isBusy.value) return;
  busy.value = true;
  feedback.value = '';
  try {
    if ('text' in change) {
      await api.reply(message.id, change.text, controller.signal);
      message.reply = message.draft = '';
      feedback.value = '回复已发送';
    } else {
      await api.updateMail(message.id, change, controller.signal);
      Object.assign(message, change);
      if (change.draft === '') message.reply = '';
      if (change.folder) {
        stopReading();
        selected.value = undefined;
        reading.value = false;
        await reload();
      }
    }
    if (selected.value === message && !currentMessages.value.includes(message)) {
      selected.value = undefined;
      reading.value = false;
    }
  } catch (err) {
    if (!controller.signal.aborted) feedback.value = 'text' in change ? sendError(err) : '操作失败，请重试';
  } finally {
    busy.value = false;
  }
}

const dateFormat = computed(() => new Intl.DateTimeFormat(locale.value, { month: 'short', day: 'numeric' }));
const starLabel = computed(() => t(selected.value?.starred ? '取消星标' : '添加星标'));
const readLabel = computed(() => t(selected.value?.unread ? '标为已读' : '标为未读'));
</script>

<template>
  <RequestState v-if="!data" :locale="locale" :error="error" @retry="refresh" />
  <div v-else class="mailbox" :class="{ reading: reading && selected }" :aria-busy="isBusy" @keydown.esc="returnToList">
    <SectionHeading class="mail-heading" :title="PROJECT.mail.title" :locale="locale" :count="filtered.length">
      <span class="mail-label"><Mail :size="16" />{{ t('私人邮箱') }}</span>
      <small v-if="composeStatus" role="status">{{ t(composeStatus) }}</small>
      <button type="button" class="tool" :title="t('刷新邮件')" :aria-label="t('刷新邮件')" :disabled="isBusy || isLoadingBody" @click="refresh"><RefreshCw :size="16" /></button>
      <button v-if="canSend" type="button" class="save" @click="composer?.showModal()"><FilePenLine :size="15" />{{ t('写邮件') }}</button>
    </SectionHeading>
    <aside>
      <div class="folder-heading">{{ t('文件夹') }}</div>
      <div class="folders" role="group" :aria-label="t('文件夹')">
        <button v-for="item in FOLDERS" :key="item.id" :aria-pressed="folder === item.id" @click="folder = item.id">
          <component :is="item.icon" :size="16" />{{ t(item.label) }}<span>{{ count(item.id) || '' }}</span>
        </button>
      </div>
      <div v-if="mailbox.labels.size" class="folders" role="group" :aria-label="t('标签')">
        <button v-for="label in mailbox.labels" :key="label" :aria-pressed="folder === `tag:${label}`" @click="folder = `tag:${label}`">
          <Tag :size="15" />{{ label }}<span>{{ count(`tag:${label}`) }}</span>
        </button>
      </div>
    </aside>

    <section class="message-list">
      <div class="list-heading">
        <h2 class="folder-name">
          {{ folderLabel }}<ChevronDown class="compact" :size="16" />
          <select v-model="folder" class="compact" :aria-label="t('文件夹')">
            <option v-for="item in FOLDERS" :key="item.id" :value="item.id">{{ t(item.label) }} {{ count(item.id) || '' }}</option>
            <optgroup v-if="mailbox.labels.size" :label="t('标签')">
              <option v-for="label in mailbox.labels" :key="label" :value="`tag:${label}`">{{ label }} {{ count(`tag:${label}`) }}</option>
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
      <p v-if="error" class="feedback" role="alert">{{ t(error) }}</p>
      <div :key="`${folder}-${unread}`" ref="list" class="results filter-fade">
        <button v-for="message in filtered" :key="message.id" class="message" :aria-current="selected === message" :disabled="isBusy" @click="open(message)">
          <span class="byline">
            <b>{{ message.sender }}</b>
            <i v-if="message.unread" :aria-label="t('未读')" role="img" />
            <Star v-if="message.starred" fill="currentColor" :size="12" :aria-label="t('星标邮件')" />
            <time :datetime="message.date">{{ dateFormat.format(new Date(message.date)) }}</time>
          </span>
          <span>{{ message.subject }}</span>
          <span v-if="message.body || (folder === 'drafts' && message.draft)" class="excerpt">{{ folder === 'drafts' ? message.draft : message.body }}</span>
          <span v-if="message.label" class="tag"><Tag :size="12" />{{ message.label }}</span>
        </button>
        <p v-if="!filtered.length" class="empty" role="status">{{ t(query.trim() ? '没有匹配的邮件' : '暂无邮件') }}</p>
      </div>
    </section>

    <section class="reader">
      <template v-if="selected">
        <div class="toolbar">
          <button ref="back" class="tool back" :title="t('返回列表')" :aria-label="t('返回列表')" @click="returnToList"><ArrowLeft :size="17" /></button>
          <button v-if="selected.folder === 'inbox'" class="tool" :disabled="isBusy" :title="t('归档')" :aria-label="t('归档')" @click="update(selected, { folder: 'archive' })"><Archive :size="17" /></button>
          <button v-else class="tool" :disabled="isBusy" :title="t('移到收件箱')" :aria-label="t('移到收件箱')" @click="update(selected, { folder: 'inbox' })"><Inbox :size="17" /></button>
          <button v-if="selected.folder !== 'trash'" class="tool" :disabled="isBusy" :title="t('删除')" :aria-label="t('删除')" @click="update(selected, { folder: 'trash' })"><Trash2 :size="17" /></button>
          <button class="tool" :disabled="isBusy" :title="readLabel" :aria-label="readLabel" @click="update(selected, { unread: !selected.unread })"><component :is="selected.unread ? MailOpen : Mail" :size="17" /></button>
          <button class="tool" :disabled="isBusy" :title="starLabel" :aria-label="starLabel" @click="update(selected, { starred: !selected.starred })"><Star :size="17" :fill="selected.starred ? 'currentColor' : 'none'" /></button>
          <button v-if="selected.folder !== 'trash'" class="tool reply" :title="t('回复')" :aria-label="t('回复')" @click="replyBox?.focus()"><Reply :size="17" /></button>
        </div>
        <p v-if="feedback" role="status" class="feedback">{{ t(feedback) }}</p>
        <article :key="selected.id" class="section-reveal">
          <header>
            <span class="avatar">{{ selected.sender.split(' ').slice(0, 2).map(word => word[0]).join('') }}</span>
            <div><b>{{ selected.sender }}</b><small>{{ selected.address }}</small></div>
            <time :datetime="selected.date">{{ dateFormat.format(new Date(selected.date)) }} · {{ selected.date.slice(11) }}</time>
          </header>
          <h2>{{ selected.subject }}</h2>
          <p v-if="isLoadingBody" role="status">{{ t('正在加载') }}</p>
          <p v-else-if="bodyError" role="alert">{{ t(bodyError) }} <button type="button" class="tool" :disabled="isBusy" @click="read(selected)">{{ t('重试') }}</button></p>
          <p v-else>{{ selected.body }}</p>
        </article>
        <form v-if="selected.folder !== 'trash'" @submit.prevent="update(selected, { draft: selected.reply })">
          <textarea ref="replyBox" v-model="selected.reply" :readonly="isBusy" :aria-label="t('回复')" :placeholder="t('回复 {sender}…', { sender: selected.sender })" rows="3" maxlength="30000" @input="feedback = ''" />
          <div class="draft-actions">
            <small role="status">{{ selected.draft && selected.draft === selected.reply ? t('草稿已保存') : '' }}</small>
            <button v-if="selected.reply || selected.draft" type="button" class="tool" :disabled="isBusy" :title="t('丢弃草稿')" :aria-label="t('丢弃草稿')" @click="update(selected, { draft: '' })"><Trash2 :size="16" /></button>
            <button class="tool" :aria-label="t('保存草稿')" :title="t('保存草稿')" :disabled="isBusy || !selected.reply.trim() || selected.reply === selected.draft"><FilePenLine :size="15" /></button>
            <button type="button" class="save" :disabled="isBusy || canSend === false || !selected.reply.trim()" @click="update(selected, { text: selected.reply })"><Send :size="15" />{{ t('发送') }}</button>
          </div>
        </form>
      </template>
      <p v-else class="empty"><MailOpen :size="26" />{{ t('选择一封邮件') }}</p>
    </section>
  </div>
  <dialog ref="composer" class="composer" :aria-label="t('写邮件')" @cancel="sending && $event.preventDefault()">
    <form @submit.prevent="sendNew">
      <header><h2>{{ t('写邮件') }}</h2><button type="button" class="tool" :aria-label="t('关闭')" :disabled="sending" @click="composer?.close()"><X :size="18" /></button></header>
      <label>{{ t('收件人') }}<input v-model.trim="compose.to" type="email" placeholder="name@example.com"
        autocomplete="off" required maxlength="254" :readonly="sending" autofocus></label>
      <label>{{ t('主题') }}<input v-model.trim="compose.subject" :placeholder="t('输入邮件主题')" required maxlength="512" :readonly="sending"></label>
      <label>{{ t('正文') }}<textarea v-model="compose.text" :placeholder="t('写下邮件内容…')" required maxlength="30000" rows="7" :readonly="sending" /></label>
      <p v-if="composeError" class="feedback" role="alert">{{ t(composeError) }}</p>
      <div class="draft-actions"><button class="save" :disabled="sending || !compose.text.trim()"><Send :size="15" />{{ t(sending ? '正在发送' : '发送') }}</button></div>
    </form>
  </dialog>
</template>

<style scoped src="./mailbox.css"></style>

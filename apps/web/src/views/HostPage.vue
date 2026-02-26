<script setup lang="ts">
import { computed, ref } from "vue";
import { API_URL } from "../config";

type CreateEventResponse =
  | {
      ok: true;
      event: { code: string; title: string; settings: { requireLogin: boolean; preModeration: boolean } };
      hostKey: string;
    }
  | { ok: false; error: string };

const title = ref("我的活动");
const requireLogin = ref(false);
const preModeration = ref(false);

const rateWindowMs = ref(10_000);
const maxMessagesPerToken = ref(4);
const maxMessagesPerIp = ref(12);

const loading = ref(false);
const error = ref<string | null>(null);
const createdCode = ref<string | null>(null);
const createdHostKey = ref<string | null>(null);

const eventLink = computed(() => (createdCode.value ? `/e/${createdCode.value}` : null));
const moderationLink = computed(() => (createdCode.value ? `/m/${createdCode.value}` : null));
const screenLink = computed(() => (createdCode.value ? `/screen/${createdCode.value}` : null));

function hostKeyStorageKey(code: string) {
  return `hivibe:hostKey:${code}`;
}

async function onCreate() {
  loading.value = true;
  error.value = null;
  createdCode.value = null;
  createdHostKey.value = null;
  try {
    const res = await fetch(`${API_URL}/api/events`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: title.value,
        settings: {
          requireLogin: requireLogin.value,
          preModeration: preModeration.value,
          rateLimit: {
            windowMs: rateWindowMs.value,
            maxMessagesPerToken: maxMessagesPerToken.value,
            maxMessagesPerIp: maxMessagesPerIp.value
          }
        }
      })
    });
    const json = (await res.json()) as CreateEventResponse;
    if (!json.ok) {
      error.value = json.error;
      return;
    }
    createdCode.value = json.event.code;
    createdHostKey.value = json.hostKey;
    localStorage.setItem(hostKeyStorageKey(json.event.code), json.hostKey);
  } catch (e) {
    error.value = e instanceof Error ? e.message : "UNKNOWN";
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <main style="max-width: 720px; margin: 24px auto; padding: 0 16px">
    <h1>主持人</h1>
    <div style="display: grid; gap: 12px">
      <label>
        标题
        <input v-model="title" />
      </label>

      <label>
        <input v-model="requireLogin" type="checkbox" />
        Require login (暂不支持真实登录，开启后匿名加入会被拒绝)
      </label>

      <label>
        <input v-model="preModeration" type="checkbox" />
        Pre-moderation (消息先进入待审核)
      </label>

      <div style="border: 1px solid #ddd; border-radius: 8px; padding: 12px">
        <p style="margin: 0 0 8px"><b>Rate limit</b>（按活动生效，服务端会同时按 token + IP 限流）</p>
        <label>
          Window (ms)
          <input v-model.number="rateWindowMs" type="number" min="1000" max="120000" step="1000" />
        </label>
        <label>
          Max messages / token / window
          <input v-model.number="maxMessagesPerToken" type="number" min="1" max="50" />
        </label>
        <label>
          Max messages / IP / window
          <input v-model.number="maxMessagesPerIp" type="number" min="1" max="200" />
        </label>
      </div>

      <button :disabled="loading" @click="onCreate">创建活动</button>

      <p v-if="error" style="color: #b42318">错误：{{ error }}</p>

      <div v-if="createdCode">
        <p>活动码：<b>{{ createdCode }}</b></p>
        <p>
          参与链接：
          <RouterLink :to="eventLink!">{{ eventLink }}</RouterLink>
        </p>

        <p>
          审核链接：
          <RouterLink :to="moderationLink!">{{ moderationLink }}</RouterLink>
        </p>

        <p>
          大屏幕：
          <RouterLink :to="screenLink!">{{ screenLink }}</RouterLink>
        </p>

        <div v-if="createdHostKey" style="border: 1px solid #ddd; border-radius: 8px; padding: 12px">
          <p style="margin: 0 0 8px"><b>Host key</b>（请保存；换设备需要手动输入）</p>
          <code style="display: block; white-space: pre-wrap">{{ createdHostKey }}</code>
        </div>
      </div>

      <p>
        <RouterLink to="/">返回加入页</RouterLink>
      </p>
    </div>
  </main>
</template>

<template>
  <div class="w-full">
    <button
      @click="emit('sync')"
      :disabled="isSyncing"
      class="steam-button w-full px-4 py-2 bg-[#2a475e] text-[#66c0f4] border border-[#66c0f4] rounded-lg font-semibold text-sm hover:bg-[#66c0f4] hover:text-white disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-300"
    >
      <span v-if="isSyncing" class="flex items-center justify-center space-x-2">
        <div class="loading-spinner w-4 h-4"></div>
        <span>{{ getMessage('popup_syncing', undefined, 'Syncing...') }}</span>
      </span>
      <span v-else>{{ getMessage('popup_sync_btn', undefined, 'Sync Collections Cache') }}</span>
    </button>

    <div v-if="isSyncing" class="mt-2 text-center animate-fade-in">
      <div class="w-full bg-gray-700 rounded-full h-2.5 mt-1 overflow-hidden">
        <div
          class="bg-steam-light-green h-2.5 rounded-full transition-all duration-300"
          :style="{ width: `${clampedProgress}%` }"
        ></div>
      </div>
      <p class="text-xs text-steam-light-green mt-1">
        <template v-if="syncPhase === 'sizes'">
          {{ getMessage('popup_sync_sizes_progress', undefined, 'Syncing item sizes:') }}
          {{ syncCurrent }} / {{ syncTotal }}
        </template>
        <template v-else>
          {{ getMessage('popup_sync_progress', undefined, 'Syncing in background:') }}
          {{ syncCurrent }} / {{ syncTotal }}
          {{ getMessage('popup_collections_text', undefined, 'Collections') }}
        </template>
      </p>
    </div>

    <div
      v-if="cacheItemCount > 0 && !isSyncing"
      class="mt-2 text-center animate-fade-in flex flex-col items-center"
    >
      <p class="text-xs text-steam-blue">
        {{ getMessage('popup_cache_items', undefined, 'Cached Items:') }}
        <span class="text-steam-light-green font-semibold">{{ cacheItemCount }}</span>
        ({{ cacheSizeKB }} KB)
      </p>
      <button
        type="button"
        @click="showDebug = !showDebug"
        class="mt-1 text-[10px] text-steam-blue hover:text-steam-light-green underline"
      >
        {{
          showDebug
            ? getMessage('popup_hide_cache', undefined, 'Hide Cache Data')
            : getMessage('popup_view_cache', undefined, 'View Cache Data')
        }}
      </button>
    </div>

    <div v-if="showDebug" class="mt-2 w-full animate-fade-in">
      <textarea
        readonly
        class="w-full h-32 text-xs bg-gray-800 text-steam-light-green p-2 rounded custom-scrollbar border border-gray-600 focus:outline-none"
        :value="debugCacheContent"
      ></textarea>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { getMessage } from '~/src/utils/i18n'

const props = defineProps<{
  isSyncing: boolean
  syncPhase?: string
  syncProgress: number
  syncCurrent: number
  syncTotal: number
  cacheItemCount: number
  cacheSizeKB: number
  debugCacheContent: string
}>()

const emit = defineEmits<{
  sync: []
}>()

const showDebug = ref(false)

const clampedProgress = computed(() => Math.max(0, Math.min(100, props.syncProgress)))
</script>

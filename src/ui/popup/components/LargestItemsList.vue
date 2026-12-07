<template>
  <div v-if="items.length > 0 || ownedItems.length > 0" class="w-full animate-fade-in">
    <div class="scsv-largest-header">
      <h2 class="text-xs font-semibold text-steam-light-green text-left truncate">
        {{ getMessage('popup_largest_title', undefined, 'Largest items') }}
        <span v-if="activeMode === 'checked' && collectionTitle" class="font-normal text-steam-blue">
          · {{ collectionTitle }}
        </span>
      </h2>
      <div
        class="scsv-largest-toggle"
        role="group"
        :aria-label="getMessage('popup_largest_title', undefined, 'Largest items')"
      >
        <button
          type="button"
          class="scsv-largest-toggle-btn"
          :class="{ 'is-active': activeMode === 'checked' }"
          :aria-pressed="activeMode === 'checked'"
          @click="userMode = 'checked'"
        >
          {{ getMessage('popup_largest_checked', undefined, 'Checked') }}
        </button>
        <button
          type="button"
          class="scsv-largest-toggle-btn"
          :class="{ 'is-active': activeMode === 'owned' }"
          :aria-pressed="activeMode === 'owned'"
          @click="userMode = 'owned'"
        >
          {{ getMessage('popup_largest_owned', undefined, 'Owned') }}
        </button>
      </div>
    </div>
    <ul v-if="displayedItems.length > 0" class="scsv-overview-list custom-scrollbar">
      <li
        v-for="item in displayedItems"
        :key="`${activeMode}-${item.id}`"
        class="scsv-overview-row"
      >
        <div class="scsv-overview-main">
          <a
            :href="`https://steamcommunity.com/sharedfiles/filedetails/?id=${item.id}`"
            target="_blank"
            rel="noopener noreferrer"
            class="scsv-overview-name"
            :title="item.title"
          >
            {{ item.title }}
          </a>
          <span
            v-if="activeMode === 'owned' && item.collectionTitle"
            class="scsv-overview-sub"
            :title="item.collectionTitle"
          >
            {{ item.collectionTitle }}
          </span>
        </div>
        <span class="scsv-overview-size">{{ item.size }}</span>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { getMessage } from '~/src/utils/i18n'

export interface LargestItem {
  id: string
  title: string
  size: string
  collectionTitle?: string
}

const props = defineProps<{
  items: LargestItem[]
  ownedItems: LargestItem[]
  collectionTitle: string
}>()

const userMode = ref<'checked' | 'owned' | null>(null)

const activeMode = computed<'checked' | 'owned'>(
  () => userMode.value ?? (props.items.length > 0 ? 'checked' : 'owned')
)

const displayedItems = computed(() =>
  activeMode.value === 'owned' ? props.ownedItems : props.items
)
</script>

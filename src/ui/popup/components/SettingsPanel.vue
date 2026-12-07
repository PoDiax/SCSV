<template>
  <section class="scsv-settings-card w-full animate-slide-in">
    <div class="scsv-setting-row">
      <div class="scsv-setting-text">
        <label
          id="scsv-hide-collected-label"
          for="scsv-hide-collected-toggle"
          class="scsv-setting-label"
        >
          {{ getMessage('popup_hide_collected_label', undefined, 'Hide collected items in search') }}
        </label>
        <p id="scsv-hide-collected-desc" class="scsv-setting-desc">
          {{
            getMessage(
              'popup_hide_collected_desc',
              undefined,
              'Hide workshop search results already in your collections'
            )
          }}
        </p>
      </div>

      <label class="scsv-switch" for="scsv-hide-collected-toggle">
        <input
          id="scsv-hide-collected-toggle"
          type="checkbox"
          role="switch"
          class="sr-only scsv-switch-input"
          :checked="hideCollectedInSearch"
          :aria-checked="hideCollectedInSearch"
          aria-labelledby="scsv-hide-collected-label"
          aria-describedby="scsv-hide-collected-desc"
          @change="onToggle"
        >
        <span
          class="scsv-switch-track"
          :class="{ 'is-checked': hideCollectedInSearch }"
          aria-hidden="true"
        >
          <span
            class="scsv-switch-thumb"
            :class="{ 'is-checked': hideCollectedInSearch }"
          ></span>
        </span>
      </label>
    </div>

    <div class="scsv-setting-row scsv-setting-row--stacked">
      <div class="scsv-setting-text">
        <span id="scsv-size-position-label" class="scsv-setting-label">
          {{ getMessage('popup_size_position_label', undefined, 'Size badge position') }}
        </span>
        <p id="scsv-size-position-desc" class="scsv-setting-desc">
          {{
            getMessage(
              'popup_size_position_desc',
              undefined,
              'Where item sizes appear on collection items'
            )
          }}
        </p>
      </div>

      <div
        class="scsv-segmented"
        role="radiogroup"
        aria-labelledby="scsv-size-position-label"
        aria-describedby="scsv-size-position-desc"
      >
        <button
          v-for="option in positionOptions"
          :key="option.value"
          type="button"
          role="radio"
          class="scsv-segmented-btn"
          :class="{ 'is-active': sizeBadgePosition === option.value }"
          :aria-checked="sizeBadgePosition === option.value"
          @click="onSelectPosition(option.value)"
        >
          {{ getMessage(option.messageKey, undefined, option.fallback) }}
        </button>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import type { SizeBadgePosition } from '~/src/types'
import { getMessage } from '~/src/utils/i18n'

const positionOptions: ReadonlyArray<{
  value: SizeBadgePosition
  messageKey: string
  fallback: string
}> = [
  { value: 'left', messageKey: 'popup_size_position_left', fallback: 'Left' },
  { value: 'inside', messageKey: 'popup_size_position_inside', fallback: 'Inside' },
]

defineProps<{
  hideCollectedInSearch: boolean
  sizeBadgePosition: SizeBadgePosition
}>()

const emit = defineEmits<{
  toggle: [enabled: boolean]
  'change-size-position': [position: SizeBadgePosition]
}>()

const onToggle = (event: Event) => {
  const target = event.target as HTMLInputElement | null
  emit('toggle', Boolean(target?.checked))
}

const onSelectPosition = (position: SizeBadgePosition) => {
  emit('change-size-position', position)
}
</script>

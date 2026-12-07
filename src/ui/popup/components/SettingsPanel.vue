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

    <div class="scsv-setting-row">
      <div class="scsv-setting-text">
        <label
          id="scsv-auto-calculate-label"
          for="scsv-auto-calculate-toggle"
          class="scsv-setting-label"
        >
          {{ getMessage('popup_auto_calculate_label', undefined, 'Auto-calculate sizes') }}
        </label>
        <p id="scsv-auto-calculate-desc" class="scsv-setting-desc">
          {{
            getMessage(
              'popup_auto_calculate_desc',
              undefined,
              'Automatically calculate sizes on collection pages (off = click to calculate)'
            )
          }}
        </p>
      </div>

      <label class="scsv-switch" for="scsv-auto-calculate-toggle">
        <input
          id="scsv-auto-calculate-toggle"
          type="checkbox"
          role="switch"
          class="sr-only scsv-switch-input"
          :checked="autoCalculate"
          :aria-checked="autoCalculate"
          aria-labelledby="scsv-auto-calculate-label"
          aria-describedby="scsv-auto-calculate-desc"
          @change="onAutoCalculateToggle"
        >
        <span
          class="scsv-switch-track"
          :class="{ 'is-checked': autoCalculate }"
          aria-hidden="true"
        >
          <span
            class="scsv-switch-thumb"
            :class="{ 'is-checked': autoCalculate }"
          ></span>
        </span>
      </label>
    </div>

    <div class="scsv-setting-row">
      <div class="scsv-setting-text">
        <label
          id="scsv-animation-delays-label"
          for="scsv-animation-delays-toggle"
          class="scsv-setting-label"
        >
          {{ getMessage('popup_animation_delays_label', undefined, 'Animation delays') }}
        </label>
        <p id="scsv-animation-delays-desc" class="scsv-setting-desc">
          {{
            getMessage(
              'popup_animation_delays_desc',
              undefined,
              'Keep brief visual delays on recalculation (off = instant)'
            )
          }}
        </p>
      </div>

      <label class="scsv-switch" for="scsv-animation-delays-toggle">
        <input
          id="scsv-animation-delays-toggle"
          type="checkbox"
          role="switch"
          class="sr-only scsv-switch-input"
          :checked="animationDelays"
          :aria-checked="animationDelays"
          aria-labelledby="scsv-animation-delays-label"
          aria-describedby="scsv-animation-delays-desc"
          @change="onAnimationDelaysToggle"
        >
        <span
          class="scsv-switch-track"
          :class="{ 'is-checked': animationDelays }"
          aria-hidden="true"
        >
          <span
            class="scsv-switch-thumb"
            :class="{ 'is-checked': animationDelays }"
          ></span>
        </span>
      </label>
    </div>

    <div class="scsv-setting-row">
      <div class="scsv-setting-text">
        <span id="scsv-unit-label" class="scsv-setting-label">
          {{ getMessage('popup_unit_label', undefined, 'Size unit') }}
        </span>
      </div>

      <div
        class="scsv-segmented scsv-segmented--compact"
        role="radiogroup"
        aria-labelledby="scsv-unit-label"
      >
        <button
          type="button"
          role="radio"
          class="scsv-segmented-btn"
          :class="{ 'is-active': !useGB }"
          :aria-checked="!useGB"
          @click="onSelectUnit(false)"
        >
          MB
        </button>
        <button
          type="button"
          role="radio"
          class="scsv-segmented-btn"
          :class="{ 'is-active': useGB }"
          :aria-checked="useGB"
          @click="onSelectUnit(true)"
        >
          GB
        </button>
      </div>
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
  autoCalculate: boolean
  animationDelays: boolean
  useGB: boolean
  sizeBadgePosition: SizeBadgePosition
}>()

const emit = defineEmits<{
  toggle: [enabled: boolean]
  'toggle-auto-calculate': [enabled: boolean]
  'toggle-animation-delays': [enabled: boolean]
  'change-unit': [useGB: boolean]
  'change-size-position': [position: SizeBadgePosition]
}>()

const onToggle = (event: Event) => {
  const target = event.target as HTMLInputElement | null
  emit('toggle', Boolean(target?.checked))
}

const onAutoCalculateToggle = (event: Event) => {
  const target = event.target as HTMLInputElement | null
  emit('toggle-auto-calculate', Boolean(target?.checked))
}

const onAnimationDelaysToggle = (event: Event) => {
  const target = event.target as HTMLInputElement | null
  emit('toggle-animation-delays', Boolean(target?.checked))
}

const onSelectUnit = (nextUseGB: boolean) => {
  emit('change-unit', nextUseGB)
}

const onSelectPosition = (position: SizeBadgePosition) => {
  emit('change-size-position', position)
}
</script>

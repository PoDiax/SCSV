<template>
  <div v-if="collections.length > 0" class="w-full animate-fade-in">
    <h2 class="text-xs font-semibold text-steam-light-green mb-1 text-left">
      {{ getMessage('popup_overview_title', undefined, 'Collections') }}
    </h2>
    <div class="scsv-overview-list custom-scrollbar">
      <a
        v-for="collection in collections"
        :key="collection.id"
        :href="`https://steamcommunity.com/sharedfiles/filedetails/?id=${collection.id}`"
        target="_blank"
        rel="noopener noreferrer"
        class="scsv-overview-row"
      >
        <span class="scsv-overview-name">{{ collection.title }}</span>
        <span class="scsv-overview-size">
          {{ formatCollectionSize(collection) }}
          <span
            v-if="collection.knownCount < collection.count"
            class="scsv-overview-partial"
            :title="`${collection.knownCount}/${collection.count}`"
          >*</span>
        </span>
      </a>
    </div>
  </div>

  <p v-else-if="loaded" class="text-xs text-steam-blue text-center">
    {{ getMessage('popup_overview_empty', undefined, 'No size data yet – sync the cache.') }}
  </p>
</template>

<script setup lang="ts">
import { FileFormatter } from '~/src/utils/formatter'
import { getMessage } from '~/src/utils/i18n'

export interface CollectionSummary {
  id: string
  title: string
  count: number
  totalBytes: number
  knownCount: number
}

defineProps<{
  collections: CollectionSummary[]
  loaded: boolean
}>()

const formatCollectionSize = (collection: CollectionSummary): string => {
  if (collection.knownCount === 0) {
    return getMessage('popup_unknown_size', undefined, 'Unknown')
  }
  return FileFormatter.formatSteamSize(collection.totalBytes)
}
</script>

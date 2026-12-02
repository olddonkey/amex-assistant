Vertical multi-select card filter dropdown ("which card(s) am I looking at"), replacing the horizontally scrolling card-chip row across 可加 / 已加 / Benefits. Active (narrowed) trigger and checked boxes read `--navy` (filter/view state, never `--amex-blue`). Opens a scrollable list (`max-height: 300px`) with `全部卡`, primary/supplementary groups, per-view counts, a `只看这张` single-card shortcut on hover/focus, and a search input when 6+ cards are offered.
```jsx
<CardSelect value={['PLAT', 'GOLD']} cards={cards} counts={counts} allCount={143} />
```
Rule: mutually exclusive with any other open dropdown; selecting every card or unticking the last card normalizes back to `'all'`.

# Meal Detail Route

This dynamic route reads a stable local meal ID and presents the retained item
snapshots and complete revision history. It handles an unavailable record with a
recoverable route state because browser data remains under the user's control.
The current revision also displays its saved nutrient totals and identifies
incomplete evidence separately from measured zero. Previously published
revisions remain readable with their original fields.
The highlight grid keeps energy, protein, carbohydrate, and total fat stable,
then adds no more than two catalog-aware nutrient signatures. Each smart card
states whether it is a strong contribution, a distinctive source, or a
watch-out and links to the corresponding catalog ranking.

[Meals Route](../README.md) · [View page.tsx](page.tsx)

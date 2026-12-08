# Independent table directory
- Reference: [TanStack Virtual](https://github.com/TanStack/virtual), windowed row rendering without adding a dependency.
- Card and table directory rendering/query paths are independent. Table uses one current parent and breadcrumbs, with chat links and separate item-count navigation.
- IndexedDB stores JSON metadata per node, compound parent/rank keys, name prefix index and branch counts. No message or attachment bodies. First build traverses each directory; in-app successful create/update/delete/order operations patch the index under the existing structural lock.
- An external cloud sync reporting repository changes invalidates the local index. Explicit Refresh rebuilds once to reconcile changes from external processes that do not emit app events. No background source scans during normal browsing.
- Table search is name prefix, not substring. Existing edit/delete/move workflow switches to card management; existing authorization checks are retained. Table mode preference is scoped to storage identity. 
- Existing cloud transport owns HTTP logging; IndexedDB operations do not emit synthetic HTTP events. UI events use the existing foreground chain and record pipeline.
- Release remains controlled by release.json; new imports use the generated cache tag.

# @smartsense/platform

Mobile platform abstractions for SmartSense: platform information, OS checks, a typed
`platformSelect`, and capability checks that return `Result` values instead of throwing.

Depends on `@smartsense/core` and `@smartsense/types`. `react-native` is a peer dependency supplied
by the consuming app.

```ts
import { getPlatformInfo, requireCapability } from '@smartsense/platform';
```

See [docs/PACKAGES.md](../../docs/PACKAGES.md) for the full export list.

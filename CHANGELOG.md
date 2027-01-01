# Changelog

## [1.11.0](https://github.com/simpel/nom-nom/compare/v1.10.0...v1.11.0) (2026-12-31)


### Features

* free Nom Nom Pro while payments are off, and daily AI limits per user ([#161](https://github.com/simpel/nom-nom/issues/161)) ([4f4d4a1](https://github.com/simpel/nom-nom/commit/4f4d4a1ef589774ea9310bd93125d64894a60001))
* run Prisma 8 beside Prisma 7, dev login, and TestFlight only on releases ([#163](https://github.com/simpel/nom-nom/issues/163)) ([38ba262](https://github.com/simpel/nom-nom/commit/38ba262e12a14e15d7ed0a932b0446f3168b0a31))

## [1.10.0](https://github.com/simpel/nom-nom/compare/v1.9.0...v1.10.0) (2026-12-28)


### Features

* **api:** /api/v1 for the iOS app on Postgres, photos on S3, admin off Supabase ([#152](https://github.com/simpel/nom-nom/issues/152)) ([4fa4a84](https://github.com/simpel/nom-nom/commit/4fa4a843c49bc2352ec9ffb135e64d55637ef1c7))
* **auth:** Better Auth sign-in with email codes, Apple, bearer tokens and admin roles ([#151](https://github.com/simpel/nom-nom/issues/151)) ([084df89](https://github.com/simpel/nom-nom/commit/084df894a5ed3539f7a466138bd3b8c880573fda))
* **db:** fresh Postgres schema with Prisma in packages/db ([#150](https://github.com/simpel/nom-nom/issues/150)) ([733ce81](https://github.com/simpel/nom-nom/commit/733ce8157c936c94683f96fd463544bbd50676dc))
* **deploy:** Docker image, docker-compose.prod.yml and release to Coolify ([#155](https://github.com/simpel/nom-nom/issues/155)) ([2f2a1ca](https://github.com/simpel/nom-nom/commit/2f2a1cab2a528f46f5f4f82974a4f3baefc5f757))
* **ios:** move the app onto /api/v1 with Better Auth sign-in; drop supabase-swift ([#154](https://github.com/simpel/nom-nom/issues/154)) ([a5c8bc2](https://github.com/simpel/nom-nom/commit/a5c8bc2f1acd5836e52127021539c9ea5cdaff52))
* **web:** send email from notifications@mail.nomnom.casa, replies to app@nomnom.casa ([#156](https://github.com/simpel/nom-nom/issues/156)) ([7e795f7](https://github.com/simpel/nom-nom/commit/7e795f77c99839bf30e926fff95e3204587803cb))
* **worker:** pg-boss worker for pushes, emails and recipe AI jobs; RevenueCat webhook ([#153](https://github.com/simpel/nom-nom/issues/153)) ([4a8d6d5](https://github.com/simpel/nom-nom/commit/4a8d6d5c90009d45c723a01fff097e5c1fb9788d))


### Bug Fixes

* **security:** require an admin role for /admin and /api/admin ([#146](https://github.com/simpel/nom-nom/issues/146)) ([8f6e955](https://github.com/simpel/nom-nom/commit/8f6e955f66c39dcb214cddf71ec13a7c09aa064a))

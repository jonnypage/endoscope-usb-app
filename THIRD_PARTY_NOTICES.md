# Third-party notices

The code written for this project is released under the MIT License (see [LICENSE](LICENSE)).

The repository and the built app also include third-party software under other licences. The full licence texts are in the [LICENSES](LICENSES) folder.

## Bundled prebuilt library: UVCCamera 1.0.0

`modules/uvc-camera/android/m2/` contains a prebuilt copy of `com.github.cptskippy.uvccamera:lib:1.0.0`. Its Android archive holds Java classes and four native libraries (`libUVCCamera.so`, `libuvc.so`, `libusb100.so`, `libjpeg-turbo1500.so`), which are packaged into every build of the app.

Source code for version 1.0.0 of the library, including all of the native libraries below:
https://github.com/cptskippy/UVCCamera/tree/v1.0.0

| Component | Found in | Licence | Licence text |
|---|---|---|---|
| UVCCamera | Java classes, `libUVCCamera.so` | Apache License 2.0 | [UVCCamera-Apache-2.0.txt](LICENSES/UVCCamera-Apache-2.0.txt) |
| libuvc | `libuvc.so` | BSD 3-Clause | [libuvc-BSD-3-Clause.txt](LICENSES/libuvc-BSD-3-Clause.txt) |
| libusb | `libusb100.so` | GNU LGPL 2.1 or later | [libusb-LGPL-2.1.txt](LICENSES/libusb-LGPL-2.1.txt), [libusb-AUTHORS.txt](LICENSES/libusb-AUTHORS.txt) |
| libjpeg-turbo 1.5.0 | `libjpeg-turbo1500.so` | IJG, BSD 3-Clause and zlib | [libjpeg-turbo-LICENSE.md](LICENSES/libjpeg-turbo-LICENSE.md), [libjpeg-turbo-README.ijg](LICENSES/libjpeg-turbo-README.ijg), [TurboJPEG BSD](LICENSES/libjpeg-turbo-TurboJPEG-BSD-3-Clause.txt), [SIMD zlib](LICENSES/libjpeg-turbo-SIMD-zlib.txt) |
| RapidJSON | compiled into `libUVCCamera.so` | MIT | [rapidjson-MIT.txt](LICENSES/rapidjson-MIT.txt) |

### UVCCamera

Copyright 2014-2017 saki t_saki@serenegiant.com
Copyright 2024 Oleksii Pelykh

Licensed under the Apache License, Version 2.0. This build comes from the cptskippy fork, which adds 16 KB page size support and newer Android toolchain compatibility. The upstream project does not ship a NOTICE file.

### libuvc

Copyright (C) 2010-2012 Ken Tossell. Android modifications copyright (C) 2014 saki@serenegiant.

### libusb

Copyright © 2001 Johannes Erdfelt, © 2007-2009 Daniel Drake, and the other contributors listed in the AUTHORS file.

libusb is free software licensed under the GNU Lesser General Public License, version 2.1 or (at your option) any later version. It is used here as a separate shared library (`libusb100.so`), so it can be replaced with a modified build. The corresponding source code is in `lib/src/main/jni/libusb` at the source link above.

### libjpeg-turbo

This software is based in part on the work of the Independent JPEG Group.

Copyright (C) 1991-2016, Thomas G. Lane, Guido Vollbeding (IJG code). Copyright (C) 2009-2016 D. R. Commander (TurboJPEG API). Copyright (C) 1991-2016 The libjpeg-turbo Project and many others.

### RapidJSON

Copyright (C) 2011 Milo Yip.

## JavaScript dependencies

Expo, React Native, React and the other npm packages listed in `package.json` are not stored in this repository. They are installed by `npm install`, and each package carries its own licence in `node_modules/<package>/`. Most are MIT licensed.

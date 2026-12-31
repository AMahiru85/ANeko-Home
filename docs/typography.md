# 站点字体

前台与管理后台独立部署，均自托管 Noto Sans SC。页面预载各自的 400 字重界面子集；界面子集未覆盖的字符和其他字重由 `@fontsource-variable/noto-sans-sc` 的 Unicode 分片按需提供。前台的公共页面和 Markdown 预览共用同一个字体资源。日文使用日文字体栈，代码块使用等宽字体。

界面子集由 [Google Fonts 的 Noto Sans SC 2.004 源文件](https://github.com/google/fonts/tree/2894aab31764f10f29c421bdfd2340d3b382d384/ofl/notosanssc)生成。更新时，收集当前界面文案的字符并保留基本拉丁字符、数字与常用标点。可使用 FontTools 将源文件固定为 400 字重，再生成 WOFF2：

```sh
fonttools varLib.instancer "NotoSansSC[wght].ttf" wght=400 --update-name-table -o noto-sans-sc-400.ttf
pyftsubset noto-sans-sc-400.ttf --text-file=characters.txt --flavor=woff2 --output-file=src/assets/fonts/noto-sans-sc-ui.woff2
```

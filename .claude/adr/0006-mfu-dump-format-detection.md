# Detecting a dump file's format from its content

`mfuDumpFromFile` decides which of five formats a file is **from its bytes**, in a fixed order — the Flipper Zero header line, a leading brace for proxmark3 JSON, the proxmark3 binary prefix, hex text, and page data with nothing in front of it last. A filename is consulted only to break a tie the bytes already left open, and never to overrule them.

Where two formats both fit and the filename does not settle it, **the file is still imported** — as the first format in detection order — and every reading is named in `possibleFormats`. It does not throw. The user importing a file is usually not the person who can act on "this could be two things"; handing them a dump plus the alternatives lets the UI ask, where an exception leaves them stuck. This overrides the original spec, which asked for a throw with the candidates named; the candidates are still named, in the result instead of in an error.

The order is not the whole rule, and the part that is not obvious is that **it is not first-match-wins between the last three.** The proxmark3 binary prefix and hex text are rivals: a file that reads as both reports both, and the extension is what usually settles it, since `.eml` and `.bin` do name different formats. Page data with nothing in front of it is a rival to the proxmark3 prefix alone, and only when the prefix's page field agrees with the pages behind it *and* the whole file, read as bare pages, has a page count some real product has. Against the two text formats the bare-pages reading is never offered at all; it is the last resort and nothing more.

The first two checks are first-match-wins as they read, because nothing else can look like them.

## Consequences

- **`possibleFormats` is the counterpart of `possibleTagTypes`, one level up.** The data model already answers "the file did not say which product" with a list rather than a guess or a throw (ADR 0003); a file that is a whole dump in two formats is the same question about the file itself, and gets the same shape of answer. A caller who ignores it gets the detection order's answer, which is the one the spec named.
- **The pair that can silently shift by 56 bytes is visible rather than fatal.** proxmark3's dump and the official CLI's bare page data are both written as `.bin` and differ by a fixed `56 bytes` prefix — read one as the other and every page moves. `possibleFormats` holding two entries is the signal that this is that file; a UI showing both readings' page counts lets a human settle in a glance what no rule can.
- **The extension cannot rescue that pair**, and is not expected to: `MfuDumpFormatsByFileExt` maps `bin` to both formats deliberately. Hex text against the prefix is the overlap the filename hint exists for — the one pair whose extensions differ — and without it the hint would be decoration. A 29-line hex-text file can satisfy the prefix arithmetic, since the ASCII of a hex digit is in the range a page count reaches.
- **Ordinary files never reach the ambiguity path.** A proxmark3 dump of any emulable product is 14 pages longer than the product it holds, and no emulable page count is 14 more than another, so its bare-pages reading matches no product. A hex-text file is text and its bare-pages reading is not offered at all.
- **Detection agrees with the codecs by construction.** Each check is the importer's own: the Flipper Zero `Filetype` lookup, the hex-text line parser, the proxmark3 prefix guard. None is a second copy of the rule, so no file a codec would load can be routed elsewhere, and the agreement cannot drift.
- **The codecs stay strict.** Being generous about *which* format a file is does not make the chosen codec generous about a broken file: a `.nfc` naming a product this device cannot emulate, a bad hex-text line, a wrong `FileType` are all still refused, because those decisions were made per format with their own reasons. The leniency is about picking a reading, not about accepting damage.
- **Only a file that cannot be pages at all is refused** — empty, or not ending on a page boundary. Everything else is page data at worst. That is a deliberate floor: a length that is not whole pages usually means the wrong file was picked or a download stopped half way, and reporting that beats handing back a truncated dump.
- **Adding a format means revisiting the order**, since the order is what breaks ties. A new format that a bare-pages reading could also fit needs the same rival treatment written down here.

## Considered options

**Throwing on ambiguity with the candidates named** was the original spec and the first implementation. Reversed by the repo owner on import-experience grounds: an ordinary user cannot act on an import error, so the SDK should parse whatever it can and let the caller decide, throwing only when there is genuinely nothing to return.

**Strict first-match with no ambiguity recorded at all** is what the order alone gives, and it is simpler. Rejected because it discards the one fact worth keeping: a file whose byte `11` happens to satisfy the prefix arithmetic imports 56 bytes out of step, and with nothing in the result to say so, neither the caller nor the user has any way to notice.

**Trusting the filename whenever the bytes are ambiguous** was rejected for the pair that matters, because both files are named `.bin`; where the extension does discriminate it is used, which is all "tiebreak hint" can honestly mean.

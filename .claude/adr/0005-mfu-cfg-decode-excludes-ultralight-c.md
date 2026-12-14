# The configuration-page codec excludes Ultralight C

`mfuDumpToCfg` / `mfuDumpFromCfg` decode and re-encode the four configuration pages of a MIFARE Ultralight EV1 / NTAG. **MIFARE Ultralight C is rejected with a message naming where it keeps `AUTH0` instead, rather than decoded under a shape of its own.** The two original MIFARE Ultralight types are rejected the same way; Ultralight C is the one that needed deciding, because it *is* configurable and so an argument existed for covering it.

The datasheet reading behind it: the EV1/NTAG configuration block is four consecutive pages holding `MIRROR`/`MOD`, `AUTH0`, `ACCESS`, the PWD page and the PACK page ([MF0ULX1](https://www.nxp.com/docs/en/data-sheet/MF0ULX1.pdf) §8.5.7). Ultralight C shares not one of them ([MF0ICU2](https://www.nxp.com/docs/en/data-sheet/MF0ICU2.pdf) §7.5.5): `AUTH0` is a whole page of its own at `0x2A` and `AUTH1` the page after it, `AUTH1` carries a single bit deciding whether protection covers reading as well as writing rather than an `ACCESS` byte's worth of fields, there is no mirror, no storage modulation, no counter enablement and no failed-authentication limit, and the key is 16 bytes across four pages with no pack anywhere. Two fields against twelve, and neither of the two in a position this layout would look at.

## Consequences

- **The return type stays one flat shape.** Covering Ultralight C would have meant a union of two field sets discriminated by tag type, and a caller reading `AUTH0` would first have to narrow. Every other member of this group is already keyed on `TagType`, so a caller that has narrowed to Ultralight C has narrowed everywhere else too.
- **`MfuTagTypeWithCfgPages` is the parameter type**, so the rejection is mostly a compile-time one; the runtime throw is for callers holding a tag type only known at runtime. That type already existed, drawn along exactly this line, which is what makes the decision cheap to keep consistent.
- **Ultralight C's `AUTH0` and `AUTH1` are still not reachable as fields.** They are one byte each at a page this ADR names, so a caller can write them without bit arithmetic — which is what the ticket was protecting against — but it is a real gap. If it starts to hurt, the way back in is a separate `mfuDumpToTdesCfg` pair with its own shape, not a union bolted onto this one. **(It did — see the amendment below, which is where this consequence now ends.)**
- **The lock map does not follow this line.** `mfuDumpToReadOnlyMap` accepts all nine emulable tag types, Ultralight C included, because lock bytes are a concept every product has — page 2 for the low pages, then something above them. Only the shape of the second half differs, and that fits inside one function where two field sets would not fit inside one type.

## Considered options

Decoding Ultralight C under its own shape was the alternative the ticket named. Rejected for the field-set reasons above, not because it is hard: its two fields are a byte each, and if the SDK ever gains its 3DES authentication that pair would be joined by the key, at which point a separate codec is worth writing.

Running it through the EV1/NTAG layout was never on the table — `MfuFirstCfgPageByTagType` returns `0` for it precisely so that nothing can, and pages `0x2A` to `0x2D` read as a mirror configuration would report fields the chip does not have.

## Amendment: the separate codec was written

**It started to hurt, and the way back in this ADR named was taken.** The MFU demo page needs a configuration editor, and a page that covers eight products and leaves the ninth to a hex editor would have pushed datasheet bit arithmetic into a demo page — the exact thing the SDK layer exists to prevent. So `mfuDumpToTdesCfg` / `mfuDumpFromTdesCfg` now decode and re-encode Ultralight C's `AUTH0` page, its `AUTH1` bit and its 3DES key pages, under the separate shape named above.

Everything the original decision said still holds and nothing about it is undone: `mfuDumpToCfg` / `mfuDumpFromCfg` keep `MfuTagTypeWithCfgPages`, keep one flat return type, and still reject Ultralight C. The new pair is the second codec, not a union — a caller narrows to a tag type first and then calls the codec that tag type has, which is what the ADR predicted a caller would already have done.

Three things the writing settled that the original could not:

- **The shape came out at three fields, not two.** `AUTH0` and the `AUTH1` bit were the gap this ADR recorded; the key joined them because the pages are right there and a configuration editor that can change protection but not the key it authenticates against is half a feature. That is also the "if the SDK ever gains its 3DES authentication" case arriving early — the key is a dump field whether or not we can present it to a tag.
- **`prot` is the field, not the raw bit.** `AUTH1` stores the inverse of how it reads: its bit `0` set means writing alone is protected. Naming the field after the bit would have made `true` mean less protection, so it is named and polarised to match `MfuCfg.prot`, and the byte is the implementation detail.
- **The key stays in the byte order its pages store**, with `mfuTdesKeySwapEndianness` named in its doc as the way to the order the cipher authenticates with. A codec that reads pages returns what the pages hold; converting is a separate, already-published step.

# OCR rollout handoff

Tesseract baseline revision `092ffee`. Staff-phone measurements and physical-label barcode results await an authenticated staging build.

## ONNX v1 candidate

The local scanner uses the pinned PP-LCNet document orientation model, the PP-OCRv5 **mobile** detector, and the English PP-OCRv5 recognizer from monkt with its supplied dictionary. ONNX Runtime Web 1.31.1 runs the models in WASM inside a browser worker. The source revisions, licenses and SHA-256 digests are recorded in the asset lock. The build verifies those files and ships them on the app origin. [Model and runtime lock](../ocr-models.lock.json)

| Asset set | Uncompressed size |
| --- | ---: |
| Three models and English dictionary | 19.45 MB |
| WASM and runtime module | 14.87 MB |
| Full offline cache, including app shell and worker | 35.35 MB |

Opening a booking online prepares the cache. The staff portal can reopen offline in the same previously authenticated Booking tab while the cached session is valid. The offline queue contains confirmed booking data without photos. It retries when the same authorized operator reconnects or reopens the portal. The Worker records the idempotency receipt in the same SQLite transaction as the shipment and booking event. The separate manual-booking and proof-photo workflows retain their existing behavior. Owner booking can keep scanning and queueing in an already-open tab, while reopening Owner access requires connectivity.

Scans use the existing 16 MB file ceiling and require a shortest image side of at least 180 pixels. Ambiguous or absent suggestions are flagged in review. Check the full address and recipient role before booking, particularly when a label contains handwriting, multiple stickers or neighboring text. An absent OCR AWB needs manual entry or the existing separate barcode scanner.

### Accuracy on the same photos

Both runs used the same 47 original parcel-label photos and visible reference fields in Retail Booking. Counts are **correct / wrong / blank / unverified**. An unverified suggestion lacked a sufficiently clear reference on the photo. [Per-photo field comparison](ocr-v1-field-comparison.csv)

| Field | Tesseract printed (45) | ONNX printed (45) | Tesseract handwritten recipient (2) | ONNX handwritten recipient (2) |
| --- | ---: | ---: | ---: | ---: |
| AWB number | 4 / 1 / 40 / 0 | 5 / 0 / 40 / 0 | 0 / 0 / 2 / 0 | 0 / 0 / 2 / 0 |
| Receiver | 1 / 11 / 33 / 0 | 23 / 7 / 14 / 1 | 0 / 0 / 2 / 0 | 0 / 0 / 2 / 0 |
| Receiver address | 0 / 14 / 31 / 0 | 16 / 11 / 18 / 0 | 0 / 0 / 2 / 0 | 0 / 0 / 2 / 0 |
| Receiver PIN | 17 / 5 / 23 / 0 | 20 / 0 / 25 / 0 | 0 / 1 / 1 / 0 | 0 / 0 / 2 / 0 |
| Receiver mobile | 19 / 4 / 22 / 0 | 22 / 0 / 23 / 0 | 0 / 0 / 2 / 0 | 0 / 0 / 2 / 0 |
| Destination city | 0 / 0 / 45 / 0 | 0 / 0 / 45 / 0 | 0 / 0 / 2 / 0 | 0 / 0 / 2 / 0 |
| Sender | 0 / 8 / 37 / 0 | 20 / 18 / 7 / 0 | 0 / 0 / 2 / 0 | 0 / 0 / 2 / 0 |
| Sender address | 0 / 8 / 37 / 0 | 22 / 8 / 9 / 6 | 0 / 0 / 2 / 0 | 0 / 0 / 2 / 0 |
| Sender PIN | 5 / 1 / 39 / 0 | 27 / 1 / 17 / 0 | 0 / 0 / 2 / 0 | 0 / 0 / 2 / 0 |
| Sender mobile | 5 / 2 / 38 / 0 | 16 / 0 / 26 / 3 | 0 / 0 / 2 / 0 | 0 / 0 / 2 / 0 |

Across both groups, the number of correct fields rose from 51 to 171. Wrong fields went from 55 to 45 and blank fields went from 364 to 244. Ten ONNX suggestions were unverified. Sender name errors rose from 8 to 18. Neither engine suggested a destination city on these photos. The two photos with handwritten recipients produced zero ONNX suggestions and used the retake or manual-entry path.

### Cloud Chromium timings and verification

| Measure | Tesseract baseline | ONNX v1 |
| --- | ---: | ---: |
| Median printed scan | 4.16 s | 2.61 s |
| Slowest printed scan | 19.18 s | 5.69 s |
| Median handwritten-recipient scan | 6.68 s | 2.54 s |
| Slowest handwritten-recipient scan | 7.23 s | 2.68 s |
| Cold browser sign-in, booking open, and offline cache ready | Unrecorded | 5.73 s |
| First ONNX label with assets cached and models still cold | Unrecorded | 5.69 s |

Scan timing starts at file selection and ends at review or error. The ONNX measurements used headless Chromium 156 in the Cloud workspace. The recordings were made in separate sessions. Phone model, OS, browser, first download, scan timing and live barcode outcomes require the physical-device run.

The production build passed all 60 unit tests and Worker SQLite isolation checks. Local verification covered same-origin model loading, mobile-width review at 320, 390 and 430 CSS pixels, offline staff reload and scanning, and duplicate-photo blocking. The offline scan after reload took 4.42 seconds. Upright, rotated and two-column synthetic labels each returned ten fields. The tilted fixture returned nine fields and rejected its already-booked AWB. The heavily blurred fixture returned zero suggestions and offered retake or manual entry.

An end-to-end test dropped the first successful booking response and replayed the identical request. The database had one booking event, and the client cleared the queue after the retry acknowledged it. Cloudflare packaging passed a dry run.

## OCR baseline

The two replacement ZIPs contained 48 distinct photo files. Of these, 47 showed parcel labels and one showed an e-way bill. Two photos of the same parcel label were scored separately to retain the effect of framing. The e-way bill produced zero suggestions in 5.67 seconds and is excluded from the label totals.

The test used the production build's Retail Booking OCR workflow in Chromium. Retail exposes all ten OCR fields. Suggestions were compared with the visible label before edits or applying them. A wrong suggestion includes a value from the wrong role, an incomplete identifier, or an address contaminated by other fields. Cosmetic case and punctuation differences were ignored where the value was clear. Ambiguous, obscured and unsupported source fields were flagged separately. Product notes and operational markings did not make a printed field handwritten.

Each cell gives **correct / wrong / blank**.

| Field | Printed labels (45) | Handwritten recipient labels (2) |
| --- | ---: | ---: |
| AWB number | 4 / 1 / 40 | 0 / 0 / 2 |
| Receiver | 1 / 11 / 33 | 0 / 0 / 2 |
| Receiver address | 0 / 14 / 31 | 0 / 0 / 2 |
| Receiver PIN | 17 / 5 / 23 | 0 / 1 / 1 |
| Receiver mobile | 19 / 4 / 22 | 0 / 0 / 2 |
| Destination city | 0 / 0 / 45 | 0 / 0 / 2 |
| Sender | 0 / 8 / 37 | 0 / 0 / 2 |
| Sender address | 0 / 8 / 37 | 0 / 0 / 2 |
| Sender PIN | 5 / 1 / 39 | 0 / 0 / 2 |
| Sender mobile | 5 / 2 / 38 | 0 / 0 / 2 |

The two handwritten-recipient labels have printed AWB stickers and sender details. Their one wrong receiver PIN came from the printed sender block. Sixteen of the 47 label photos produced zero suggestions. Of 364 blank fields, 263 had a visible eligible value, 41 had no eligible value, 33 were obscured or ambiguous, and 27 fell outside the current field rules.

| Photo group | Median | Range | 90th percentile |
| --- | ---: | ---: | ---: |
| Printed | 4.16 s | 1.89–19.18 s | 11.76 s |
| Handwritten recipient | 6.68 s | 6.13–7.23 s | Two samples |

Timing starts at browser file selection and ends when the review or error appears. These are Cloud Chromium timings, with both fresh and cached OCR assets in the sample. Browser runs overlapped during part of the recording. Camera, operator and staff-phone timing remain open.

## Fix order by affected field count

The browser ledger contains 318 misses and wrong suggestions. It assigns a stage to 266 and leaves 52 unresolved. Each field counts once, at the earliest stage supported by the available evidence. These are counts of affected fields. The number a proposed fix recovers requires a repeat run. [Per-field results and diagnoses](ocr-rollout-field-results.csv)

| Rank | Stage | Fields | Evidence and proposed fix |
| ---: | --- | ---: | --- |
| 1 | Orientation | 123 | Sideways and inverted photos produced scrambled text or empty suggestions. Upright retries recovered reading order and, in some cases, the exact value. Add a rotation control and a bounded upright retry when the first pass yields poor evidence. Test 90°, 180° and 270° using the original photos. |
| 2 | Spatial rules | 105 | Text from opposing columns, sender sections, shipping stickers and shop footers entered the wrong fields. Heading punctuation sometimes became a name. Preserve OCR line bounds, require clear recipient and sender regions, and stop at footer and product sections. Keep competing matches blank. Suggest a destination only when the printed locality is unambiguous in its address context. |
| 3 | Detection / page segmentation | 20 | Full-frame single-block OCR missed small label regions or merged them with packaging. An alternate segmentation pass recovered some visible text. Test tight label crops and a bounded alternative segmentation pass on affected layouts. |
| 4 | Recognition | 17 | Detected lines contained truncated AWBs, substituted digits and misread headings. Retain review, reject incomplete or conflicting identifiers, and test smaller targeted crops at sufficient resolution. Keep handwriting manual where the evidence is insufficient. |
| 5 | Validation | 1 | A foreign six-digit postal code entered the Indian PIN field. The split-AWB case also exposed a secondary validation gap. Check suggestions against the existing booking rules before showing or applying them. Preserve exact digits and leading zeroes. |

Keep Tesseract on-device and preserve carrier, booking and pricing rules. Scope any OCR review output to eligible booking fields. The current raw-text panel is unfiltered, so pricing text on a label could appear in that panel. Keep the staff review and manual fallback as rollout requirements.

### Unresolved misses

The 52 unresolved cases include 50 blanks and two wrong suggestions. Use the original photos and compare the detected line boxes with the visible field when a phone failure reproduces. The ledger retains the individual field records. [Per-field results and diagnoses](ocr-rollout-field-results.csv)

| Photo | Fields |
| --- | --- |
| L02 | Sender, sender PIN |
| L03 | Receiver, receiver address, destination city, sender address, sender PIN, sender mobile |
| L04 | Sender, sender address, sender PIN |
| L05 | Sender, sender address, sender PIN, sender mobile |
| L06 | Sender mobile |
| L07 | Receiver address (wrong), sender, sender address |
| L09 | Receiver, receiver address, sender, sender PIN |
| L14 | Receiver address |
| L15 | Sender address, sender PIN |
| L23 | AWB number, receiver, receiver address, receiver mobile, sender |
| L25 | Receiver address |
| L28 | Receiver |
| L29 | Sender address (wrong), sender PIN |
| L30 | Receiver address, sender, sender address, sender PIN, sender mobile |
| L31 | Receiver, sender address, sender PIN |
| L32 | Sender address, sender PIN |
| L35 | Sender address, sender PIN, sender mobile |
| L39 | Sender address, sender PIN |
| L46 | Sender, sender address |

## AWB barcode assessment

The separate experiment used the app's ZXing browser decoder on the stored photos. It counted the result against the intended courier AWB when the label established one. The full-frame single-pass decode took a median of 124 ms across the label photos. This is decoder time and excludes camera startup and aiming. An upright retry did not add a correct decode.

| Barcode test | Correct | Wrong | Blank |
| --- | ---: | ---: | ---: |
| Full-frame photos with a visible barcode or overlaid sticker (35) | 1 | 2 | 32 |
| Photos with no intended AWB shown (12) | 0 | 0 | 12 |
| Manually focused crops of selected stickers (8) | 3 | 1 | 4 |

Both wrong full-frame decodes were secondary postal barcodes over the courier sticker. A separate simulated-camera test decoded a single Code 128 AWB in 0.47 seconds from opening the scanner. With two plausible barcodes, it picked the wrong 14-digit code in 0.47 seconds, and the code passed booking format validation. The crop results show that framing can help. Carrier length checks alone cannot establish that a valid-looking code belongs to the shipment.

Use a scan region that matches the visible guide, check the payload against the selected carrier's existing rules, and require operator confirmation when multiple plausible codes could be present. Keep the barcode result separate from OCR scoring. [Per-photo barcode results](ocr-rollout-barcode-results.csv)

## Staff-phone verification and rollout

The staff operator is available. Physical-device measurements await the completed scorecard.

1. Record the phone model, OS version, browser version and app build. Use the existing HTTPS staff portal with a Booking account. From an authenticated session, measure the time from opening Retail Booking until **Choose Photo** is usable. Record whether the first OCR pass had fresh or cached assets, or whether cache state was unknown.
2. In **Scan booking label → Choose Photo**, use the original files for all 47 photo IDs listed in the ledger. Include both handwritten-recipient photos and both captures of the repeated parcel label. Time from confirming the file to review or error. Score unedited fields against the label, then discard. Treat a missing suggestion after a completed scan as blank. Record app errors, hangs and crashes separately so they do not inflate the blank counts. Log outcomes and timing without personal or pricing values.
3. Use one known sample for a separate offline check after at least one successful online scan. With Wi‑Fi and mobile data off, retry on the already-open booking screen. Then reload and record whether the portal, booking and OCR are usable. If a fresh-session offline check is feasible, record it separately. Restore connectivity and confirm a retry. Keep these timings out of the 47-photo online median.
4. If physical labels are available, open **Scan barcode** and aim the intended courier barcode inside the existing guide box. Time from the live preview until the first accepted result or a 15-second timeout. Compare with the intended AWB. Record correct, wrong or blank, and note permission failures, crashes or unavailable labels separately. Discard the booking.
5. Run both builds against the same 47 photos where available. Update the rankings with verified staff-phone misses and keep unresolved cases separate. Use the phone results to confirm rollout readiness.

Verification on the unchanged application baseline passed all 58 unit tests, production build, and Worker SQLite isolation and session checks. Chromium checks passed at 320, 390 and 430 CSS pixels for booking and OCR review. Barcode was exercised with a simulated camera and with stored photos. The remaining risks are false role assignment, wrong-barcode acceptance, thin handwriting coverage, uneven carrier coverage, and unmeasured physical-device performance.

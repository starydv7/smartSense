# CHW questionnaire (Q1–Q46): source specification

This is the source specification for the CHW questionnaire, as supplied. The machine-readable
configuration is in `definition.ts`, next to this file. When the two disagree, this file wins;
fix `definition.ts` and publish the change as a new questionnaire `version`.

## Rules for the whole form

- Every value goes to the DB in English. Kannada answers are mapped to English by option position.
- Codes and numbers are converted to English digits: `೧೨೩` → `123`, and `ಎ` → `A`.
- Every request also sends `asha_id` (the logged-in user) and `individual_code` (a generated ID per person).

## Page 1: Household (asked once per house)

| #   | Question (EN)                                                      | Type                          | Required / shown when                              | Validation                                                                               | DB key                           |
| --- | ------------------------------------------------------------------ | ----------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------- |
| 1   | House Number ID / Door Number ID                                   | Text (letters and digits)     | Required                                           | Not empty, max 20 characters. Kannada digits and spoken letters are converted to English | `household_code`                 |
| 2   | Family ID                                                          | Number                        | Required                                           | Digits only, 1–20 digits                                                                 | `family_code`                    |
| 3   | Head of Family Name                                                | Text (name)                   | Required                                           | Not empty. Voice drops phrases like "my name is"                                         | `head_of_family`                 |
| 4   | Date of Visit                                                      | Date                          | Required                                           | Saved as YYYY-MM-DD. Picked with a date picker; there is no voice for this question      | `date_of_visit`                  |
| 5   | State                                                              | Single choice (search list)   | Required                                           | Must be picked from the list                                                             | `state` + `state_lgd_code`       |
| 6   | District                                                           | Single choice, filtered by Q5 | Required                                           | From the list                                                                            | `district` + `district_lgd_code` |
| 7   | Taluk (shown as Block for Bengaluru)                               | Single choice, filtered by Q6 | Required                                           | From the list                                                                            | `taluk` + `taluk_lgd_code`       |
| 8   | Village/Town Name                                                  | Text (place)                  | Required                                           | Not empty                                                                                | `village_town`                   |
| 9   | Nearest Health Facility                                            | Single choice (PHC/UPHC list) | Required                                           | From the list; the English name is saved                                                 | `nearest_health_facility`        |
| 10  | Is anyone in the household currently sick or undergoing treatment? | Yes/No                        | Required                                           | Yes / No (ಹೌದು / ಇಲ್ಲ)                                                                     | `anyone_sick` (true/false)       |
| 11  | How many people have taken medicine in the last 60 days?           | Number from a list            | Required. If Q10 = No it is set to 0 automatically | If Q10 = Yes, the answer must be 1–10 (0 shows an error)                                 | `members_took_medicine_60d`      |

## Page 2: Individual / Prescription (once per person)

| #   | Question (EN)                                                                 | Type                                | Required / shown when  | Validation                                                                                                                                       | DB key                                                                                        |
| --- | ----------------------------------------------------------------------------- | ----------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| 12  | Full Name                                                                     | Text (name)                         | Required               | Not empty                                                                                                                                        | `individual_full_name`                                                                        |
| 13  | Age                                                                           | Number                              | Required               | 18–120 only, max 3 digits                                                                                                                        | `age`                                                                                         |
| 14  | Gender                                                                        | Single choice                       | Required               | Male / Female / Transgender (ಪುರುಷ / ಮಹಿಳೆ / ಟ್ರಾನ್ಸ್‌ಜೆಂಡರ್)                                                                                           | `gender`                                                                                      |
| 15  | Occupation                                                                    | Single choice (search list)         | Required               | From the list (EN + KN). The option list has not been checked                                                                                    | `occupation`                                                                                  |
| 16  | Do you have ABHA ID?                                                          | Yes/No                              | Optional               | Yes shows the ABHA Number field (voice accepts 10–16 digits) and Year of Birth (1900 to the current year) for validation. No shows "Create ABHA" | `abha_number`, `abha_official_name`, `abha_name_verified`                                     |
| 17  | Symptoms (tick all that apply)                                                | Multi-select                        | Required, at least 1   | Picking Others makes the text box required                                                                                                       | `symptoms` (array), plus `symptoms_other`                                                     |
| 18  | Do you also have any other long-term illness?                                 | Multi-select                        | Optional               | From the list                                                                                                                                    | `long_term_conditions` (array)                                                                |
| 19  | Have you been advised to take any medicine for a short course of 3 to 5 days? | Yes/No                              | Required               | No hides Q20–Q26                                                                                                                                 | `advised_short_course`                                                                        |
| 20  | From where did you get the antibiotic?                                        | Single choice                       | Required if Q19 = Yes  | Self shows Q25. Any other answer shows Q21                                                                                                       | `antibiotic_source`                                                                           |
| 21  | Do you have a prescription?                                                   | Yes/No                              | Required if Q20 ≠ Self | Yes shows Q22                                                                                                                                    | `has_prescription`                                                                            |
| 22  | Upload prescription                                                           | Photo (camera or gallery), then OCR | Required if Q21 = Yes  | An image must be attached. OCR fills in medicine names                                                                                           | `prescription_image_data` (base64), `prescription_image_mimetype`                             |
| 23  | What is the name of the medicine you were advised to take?                    | Multi-select medicine list, or text | Required if Q19 = Yes  | At least 1 medicine or some text                                                                                                                 | `medicine_name`                                                                               |
| 24  | Name of the antibiotic taken?                                                 | Multi-select (180 antibiotics)      | Required if Q19 = Yes  | At least 1. Sent as an empty array if Q19 = No                                                                                                   | `antibiotic_names` (array)                                                                    |
| 25  | Do you know the name of the medicine you took without a prescription?         | Yes/No                              | Required if Q20 = Self | Yes shows Q26                                                                                                                                    | `medicine_name_without_prescription`                                                          |
| 26  | Name of medicine taken without prescription                                   | Text                                | Required if Q25 = Yes  | Not empty                                                                                                                                        | ⚠️ Saved in the form, but the final submit sends `medicine_name` from Q23, so Q26 is not sent |

## Page 3: Course completion

| #   | Question (EN)                                                                                          | Type          | Required / shown when                                   | DB key                             |
| --- | ------------------------------------------------------------------------------------------------------ | ------------- | ------------------------------------------------------- | ---------------------------------- |
| 27  | Did you complete the full course?                                                                      | Yes/No        | Required. No shows Q28                                  | `completed_course`                 |
| 28  | Why did you stop early?                                                                                | Single choice | Required if Q27 = No. Other makes the text box required | `stop_reason`, `stop_reason_other` |
| 29  | Have you ever restarted an antibiotic course without consulting anyone because your symptoms returned? | Yes/No        | Required                                                | `restarted_course`                 |
| 30  | Did a doctor or pharmacist explain the importance of completing the full antibiotic course?            | Yes/No        | Required                                                | `explained_importance`             |
| 31  | Were you told about the dangers of antibiotic misuse?                                                  | Yes/No        | Required                                                | `told_dangers`                     |
| 32  | Do you understand the consequence of not taking the full course?                                       | Yes/No        | Required                                                | `understands_consequence`          |
| 33  | If you experience side effects from an antibiotic, what do you usually do?                             | Single choice | Required                                                | `side_effect_action`               |
| 34  | Would you like to learn more about responsible antibiotic use?                                         | Yes/No        | Required                                                | `wants_health_info`                |

## Page 4: Health-seeking behaviour

| #   | Question (EN)                                                                                                              | Type          | Required / shown when                        | DB key                                                               |
| --- | -------------------------------------------------------------------------------------------------------------------------- | ------------- | -------------------------------------------- | -------------------------------------------------------------------- |
| 35  | Where do you usually go first when someone in your family is sick?                                                         | Single choice | Required. Others makes the text box required | `first_place_sought_treatment`, `first_place_sought_treatment_other` |
| 36  | Have you ever taken medicines from a pharmacy without consulting a doctor?                                                 | Yes/No        | Required                                     | `taken_without_doctor`                                               |
| 37  | Have you ever asked for a "strong medicine" at a clinic or pharmacy for any infection such as cough, fever, diarrhoea etc? | Yes/No        | Required                                     | `asked_for_strong_medicine`                                          |
| 38  | Do you ever take antibiotics without consulting a healthcare professional? If yes, how often?                              | Single choice | Required                                     | `frequency_self_antibiotic_use`                                      |
| 39  | When deciding to take medicine, which factor influences you most?                                                          | Single choice | Required                                     | `decision_factor`                                                    |
| 40  | What do you do with unused or expired antibiotics?                                                                         | Single choice | Required. Other makes the text box required  | `unused_medicine_disposal`, `unused_medicine_disposal_other`         |

## Page 5: Information and access

| #   | Question (EN)                                                                     | Type          | Required / shown when                               | DB key                               |
| --- | --------------------------------------------------------------------------------- | ------------- | --------------------------------------------------- | ------------------------------------ |
| 41  | Where do you usually go to learn about correct antibiotic use? (select up to 2)   | Multi-select  | Required, at least 1                                | `info_sources` (array)               |
| 42  | Which of these topics have you sought information on?                             | Multi-select  | Required, at least 1                                | `topics_sought` (array)              |
| 43  | How far is the nearest reliable source for antibiotics (by travel time)?          | Single choice | Required                                            | `pharmacy_travel_time`               |
| 44  | Have you ever been turned away or unable to get antibiotics at a health facility? | Yes/No        | Required. Yes shows Q45                             | `ever_turned_away`                   |
| 45  | What was the reason?                                                              | Single choice | Required if Q44 = Yes. Saved as "N/A" when Q44 = No | `reason_turned_away`                 |
| 46  | What barriers do you face when seeking health information?                        | Multi-select  | Required. Others makes the text box required        | `barriers` (array), `barriers_other` |

## Option lists (English value saved / Kannada)

**Yes/No questions** (Q10, 16, 19, 21, 25, 27, 29–32, 34, 36, 37, 44): Yes / ಹೌದು, No / ಇಲ್ಲ

**Q17 Symptoms:**

- Fever (>38.3°C or >101°F) / ಜ್ವರ
- Chills and rigors / ಶೀತದ ಅನುಭವದೊಂದಿಗೆ ನಡುಗುವುದು
- Headache / ತಲೆನೋವು
- Retro-orbital pain / ಕಣ್ಣಿನ ಹಿಂದೆ ನೋವು
- Severe malaise / ದೌರ್ಬಲ್ಯ
- Myalgia (muscle pain) / ಸ್ನಾಯು ನೋವು
- Joint pain (arthralgia) / ಸಂಧಿ ನೋವು
- Painful swallowing / ನುಂಗುವಾಗ ನೋವು
- Sore throat / ಗಂಟಲು ನೋವು
- Tonsillar exudates / ಟಾನ್ಸಿಲ್ ಮೇಲೆ ಮಚ್ಚೆಗಳು
- Palatal petechiae / ಬಾಯಿಯ ಮೇಲ್ಭಾಗದಲ್ಲಿ ಕೆಂಪು ಕಲೆಗಳು
- Tender anterior cervical lymph nodes / ಕುತ್ತಿಗೆಯ ಮುಂಭಾಗದಲ್ಲಿ ಉಬ್ಬು
- Ear pain / ಕಿವಿ ನೋವು
- Ear discharge / ಕಿವಿಯಿಂದ ದ್ರವ
- Bulging, erythematous tympanic membrane / ಕಿವಿ ತಮಟೆ ಉಬ್ಬಿರುವುದು
- Facial pain / ಮುಖದಲ್ಲಿ ನೋವು
- Purulent nasal discharge / ಹಳದಿ ಮೂಗಿನ ಶ್ಲೇಷ್ಮ
- Cough (with or without sputum) / ಕೆಮ್ಮು
- Shortness of breath / ಉಸಿರಾಟದ ತೊಂದರೆ
- Pleuritic chest pain / ಎದೆನೋವು
- New focal chest signs / ಅಸಾಮಾನ್ಯ ಉಸಿರಾಟ ಶಬ್ದ
- Bloody diarrhea / ಮಲದಲ್ಲಿ ರಕ್ತ
- Abdominal pain / ಹೊಟ್ಟೆ ನೋವು
- Nausea or vomiting / ವಾಂತಿ
- Neck stiffness / ಕುತ್ತಿಗೆ ಚಲಿಸುವಲ್ಲಿ ತೊಂದರೆ
- Altered mental state / ಗೊಂದಲ
- Systemic signs of severe infection / ಕಡಿಮೆ ರಕ್ತದೊತ್ತಡ…
- Others / ಇತರೆ

**Q18 Long-term illness:** High BP / ರಕ್ತದೊತ್ತಡ · Sugar / ಸಕ್ಕರೆ ಕಾಯಿಲೆ · Cancer / ಕ್ಯಾನ್ಸರ್ · TB / ಕ್ಷಯರೋಗ · Leprosy / ಕುಷ್ಟರೋಗ · Heart disease / ಹೃದಯ ರೋಗ · Joint pain / ಕೀಲು ನೋವು

**Q20 Antibiotic source:** Self / ಸ್ವಯಂ · Pharmacy / ಔಷಧಾಲಯ · Doctor (Registered Medical practitioner) / ವೈದ್ಯರು (ನೋಂದಾಯಿತ) · Doctor (Faith based) / ವೈದ್ಯರು (ವಿಶ್ವಾಸ ಆಧಾರಿತ)

**Q24 Antibiotics:** 180 names, from Amikacin to Vancomycin (oral). Each has a Kannada name (`antibiotic_options_master` / `antibiotic_options_kn`).

**Q28 Stop reason:** Felt better / ಉತ್ತಮವಾಗಿ ಅನುಭವಿಸಿದೆ · Side Effects / ದುಷ್ಪರಿಣಾಮಗಳು · Couldn't afford more / ಹೆಚ್ಚು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ · Didn't understand instructions / ಸೂಚನೆಗಳನ್ನು ಅರ್ಥಮಾಡಿಕೊಳ್ಳಲಿಲ್ಲ · Could not get from doctor or pharmacy / ವೈದ್ಯರು ಅಥವಾ ಔಷಧಾಲಯದಿಂದ ಪಡೆಯಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ · Could not commute to the pharmacy / ಔಷಧಾಲಯಕ್ಕೆ ಪ್ರಯಾಣಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ · Other / ಇತರೆ

**Q33 Side-effect action:** Stop immediately and consult a health worker / ತಕ್ಷಣ ನಿಲ್ಲಿಸಿ ಆರೋಗ್ಯ ಕಾರ್ಯಕರ್ತರ ಸಂಪರ್ಕ · Reduce dosage and continue / ಪ್ರಮಾಣ ಕಡಿಮೆ ಮಾಡಿ ಮುಂದುವರಿಸುತ್ತೇನೆ · Ignore and continue / ನಿರ್ಲಕ್ಷ್ಯ ಮಾಡಿ ಮುಂದುವರಿಸುತ್ತೇನೆ · Switch to another antibiotic on my own / ಬೇರೆ ಆಂಟಿಬಯೋಟಿಕ್ ಸ್ವತಃ ಆರಂಭಿಸುತ್ತೇನೆ

**Q35 First place:** Government health centre / ಸರ್ಕಾರಿ ಆರೋಗ್ಯ ಕೇಂದ್ರ · Private clinic / ಖಾಸಗಿ ಕ್ಲಿನಿಕ್ · Private hospital / ಖಾಸಗಿ ಆಸ್ಪತ್ರೆ · Village doctor/quack / ಹಳ್ಳಿ ವೈದ್ಯರು · Pharmacy / ಔಷಧಾಲಯ · Chemist shop / ರಾಸಾಯನಿಕ ಅಂಗಡಿ · Traditional healer / ಸಾಂಪ್ರದಾಯಿಕ ವೈದ್ಯ · Home remedies / ಮನೆಮದ್ದು · Others / ಇತರೆ

**Q38 Frequency:** Always / ಯಾವಾಗಲೂ · Often / ಬಹಳಷ್ಟು ಬಾರಿ · Sometimes / ಕೆಲವೊಮ್ಮೆ · Rarely / ಅಪರೂಪವಾಗಿ · Never / ಎಂದಿಗೂ ಇಲ್ಲ

**Q39 Decision factor:** Cost of the medicine / ಔಷಧಿಯ ಬೆಲೆ · Ease of access / ಸುಲಭ ಲಭ್ಯತೆ · Previous experience (worked before) / ಹಿಂದಿನ ಅನುಭವ · Advice from trusted person / ವಿಶ್ವಾಸಾರ್ಹ ವ್ಯಕ್ತಿಯ ಸಲಹೆ · Severity of symptoms / ಲಕ್ಷಣಗಳ ತೀವ್ರತೆ

**Q40 Disposal:** Keep them for future use / ಮುಂದಿನ ಬಳಕೆಗಾಗಿ ಇಟ್ಟುಕೊಳ್ಳುತ್ತೇನೆ · Give to family/friends / ಕುಟುಂಬ / ಸ್ನೇಹಿತರಿಗೆ ಕೊಡುತ್ತೇನೆ · Return to pharmacy or clinic / ಫಾರ್ಮಸಿಗೆ ಹಿಂತಿರುಗಿಸುತ್ತೇನೆ · Throw in household garbage / ಕಸಕ್ಕೆ ಎಸೆಯುತ್ತೇನೆ · Flush in the toilet / ಶೌಚಾಲಯಕ್ಕೆ ಹಾಕುತ್ತೇನೆ · Other / ಇತರೆ

**Q41 Info sources:** Community Health Worker (e.g., ASHA) / ಸಮುದಾಯ ಆರೋಗ್ಯ ಕಾರ್ಯಕರ್ತ · Doctor or nurse / ವೈದ್ಯರು ಅಥವಾ ನರ್ಸ್ · Pharmacist/drug shop / ಔಷಧಗಾರ · TV or radio programs / ಟಿವಿ ಅಥವಾ ರೇಡಿಯೊ · Internet / social media / ಇಂಟರ್ನೆಟ್ · Family or friends / ಕುಟುಂಬ ಅಥವಾ ಸ್ನೇಹಿತರು · Printed materials / ಮುದ್ರಿತ ಸಾಮಗ್ರಿಗಳು

**Q42 Topics:** When to start antibiotics / ಯಾವಾಗ ಪ್ರಾರಂಭಿಸಬೇಕು · How long to take them / ಎಷ್ಟು ದಿನ ತೆಗೆದುಕೊಳ್ಳಬೇಕು · Possible side effects / ಸಂಭಾವ್ಯ ದುಷ್ಪರಿಣಾಮಗಳು · When not to use antibiotics / ಯಾವಾಗ ಬಳಸಬಾರದು · Antibiotic resistance / ಆಂಟಿಬಯೋಟಿಕ್ ಪ್ರತಿರೋಧ

**Q43 Travel time:** < 30 minutes / < 30 ನಿಮಿಷಗಳು · 30 minutes - 1 hour / 30 ನಿಮಿಷ - 1 ಗಂಟೆ · 1 - 2 hours / 1 - 2 ಗಂಟೆಗಳು · > 2 hours / > 2 ಗಂಟೆಗಳು

**Q45 Turned-away reason:** Stock-out (no medicines available) / ಸ್ಟಾಕ್ ಮುಗಿದಿತ್ತು · No prescription/doctor unavailable / ವೈದ್ಯರು ಲಭ್ಯ ಇರಲಿಲ್ಲ · Couldn't afford / ಹಣದ ಕೊರತೆ · Health education lack / ಆರೋಗ್ಯ ಶಿಕ್ಷಣದ ಕೊರತೆ · Used home remedy / ಮನೆಮದ್ದು ಬಳಸಿದೆ · Others / ಇತರೆ

**Q46 Barriers:** Language or literacy issues / ಭಾಷೆ ಅಥವಾ ಅಕ್ಷರಜ್ಞಾನ ಸಮಸ್ಯೆ · Lack of internet or electricity / ಇಂಟರ್ನೆಟ್ ಅಥವಾ ವಿದ್ಯುತ್ ಇಲ್ಲ · Misinformation/conflicting advice / ತಪ್ಪು ಮಾಹಿತಿ · Time constraints / ಸಮಯದ ಕೊರತೆ · Others / ಇತರೆ

## Rules for the conversational system

**Branching:**

- Q10 → Q11 (and whether the person loop runs)
- Q16 → ABHA number and year of birth
- Q17 Others → text
- Q19 → Q20–Q26
- Q20 Self → Q25/Q26; any other answer → Q21/Q22
- Q27 → Q28
- Q35, Q40 and Q46 Others → text
- Q44 → Q45

**Question types:** Yes/No, number with a range, ID or code, name, place, date, single choice, multi-select, photo.

**Choice answers:** match what the user says against both the English and the Kannada option, then save the English value.

**Multi-select answers:** the user can name several options in one sentence ("fever and cough"). Ask again for words that don't match any option.

**Numbers:** accept Kannada digits and Kannada number words. Age must be 18–120, Q11 must be 1–10, Family ID must be 1–20 digits.

**Q22 photo:** voice can't take a photo. Pause the conversation, let the user take or upload the photo, then continue.

**Confirmation:** confirm each answer before moving on, and allow "change answer" and "go back".

## Still to be supplied

- **Master lists:** states, districts and taluks with LGD codes (Q5–Q7); the PHC/UPHC list (Q9); the occupation list in English and Kannada (Q15); and the 180 antibiotics with Kannada names (Q24).
- **Q26:** the target field in the final submission. The existing `survey_rows` API has no column for it; `individual_survey` has `self_medicine_name`.

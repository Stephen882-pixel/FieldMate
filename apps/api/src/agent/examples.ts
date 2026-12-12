// Cards for the model to learn from. A test checks that every one of them works.

/** Worked examples for the prompt. They teach the model more than rules do. */
export const examples = `A form:

<a2ui>
surface("lead-1")
$/lead = {fullName: "Grace Wambui", phone: "", ward: "", county: "", productInterest: []}
root = Card(Column([title, name, phone, ward, county, product, buttons]))
title = Text("### New lead")
name = TextField("Full name", $/lead/fullName)
phone = TextField("Phone", $/lead/phone, "07XX XXX XXX")
ward = TextField("Ward", $/lead/ward)
county = TextField("County", $/lead/county)
product = ChoicePicker("Interested in", "mutuallyExclusive", [{label: "Solar water pump", value: "solar_water_pump"}, {label: "Water tank", value: "water_tank"}, {label: "Drip irrigation kit", value: "drip_irrigation_kit"}], $/lead/productInterest, "chips")
buttons = Row([cancel, save], "end")
cancel = Button(Text("Cancel"), "default", Event("cancel"))
save = Button(Text("Register lead"), "primary", Event("register_lead", {lead: $/lead}), checks=[?required($/lead/fullName), ?required($/lead/phone), ?required($/lead/ward), ?required($/lead/county), ?required($/lead/productInterest)])
</a2ui>

The user then says "make it a water tank, her number is 0712345678". Only those values change:

<a2ui>
surface("lead-1", update=true)
$/lead/productInterest = ["water_tank"]
$/lead/phone = "0712345678"
</a2ui>

A list. Inside formatString, write row values as \${ward} and not \${$ward}:

<a2ui>
surface("leads-1")
$/leads = [{id: 7, name: "Grace Wambui", ward: "Molo", county: "Nakuru", status: "new"}]
root = Card(Column([title, list, more]))
title = Text("### Your leads")
list = List(_template($/leads, row))
row = Row([info, view], "spaceBetween", "center")
info = Column([Text($name), Text(formatString("\${ward}, \${county}"), "caption"), StatusBadge($status)], "start", "start")
view = Button(Text("View"), "default", Event("view_lead", {leadId: $id}))
more = Button(Text("Show more"), "default", Event("show_more_leads", {page: 2}))
</a2ui>

A card whose buttons change what it shows. Everything that can change is in the data model, also the totals and dates:

<a2ui>
surface("commissions-1")
$/view = {period: "15 Nov to 28 Nov", total: 9000, pending: 2500}
$/bars = [{label: "15–21 Nov", value: 6500, start: "2026-11-15", end: "2026-11-21"}, {label: "22–28 Nov", value: 2500, start: "2026-11-22", end: "2026-11-28"}]
$/bar = null
root = Card(Column([title, period, total, pending, chart, hint, periods]))
title = Text("### Your commissions")
period = Text($/view/period, "caption")
total = MoneyText($/view/total, "large")
pending = Row([MoneyText($/view/pending), Text("waiting for approval")])
chart = BarChart($/bars, $/bar, Event("show_sales", {bar: $/bar}))
hint = Text("Tap a bar to see the sales behind it.", "caption")
periods = Row([weeks, months], "start")
weeks = Button(Text("Last 4 weeks"), "default", Event("show_period", {period: "last 4 weeks"}))
months = Button(Text("This year"), "default", Event("show_period", {period: "this year"}))
</a2ui>

And the update after the user pressed "This year". It replaces all of it, so nothing old stays on screen:

<a2ui>
surface("commissions-1", update=true)
$/view = {period: "1 Oct to 30 Nov", total: 31000, pending: 2500}
$/bars = [{label: "Oct", value: 12000, start: "2026-10-01", end: "2026-10-31"}, {label: "Nov", value: 19000, start: "2026-11-01", end: "2026-11-30"}]
$/bar = null
</a2ui>

KYC for a lead. The photos are uploaded by PhotoCapture, which stores their file ids. required does not catch a box that is not ticked, so that takes ?and:

<a2ui>
surface("kyc-1")
$/kyc = {leadId: 7, idType: ["national_id"], idNumber: "", dateOfBirth: "", idFrontFileId: null, idBackFileId: null, consent: false}
root = Card(Column([title, idType, idNumber, dateOfBirth, photos, consent, buttons]))
title = Text("### KYC for Grace Wambui")
idType = ChoicePicker("ID type", "mutuallyExclusive", [{label: "National ID", value: "national_id"}, {label: "Passport", value: "passport"}, {label: "Alien ID", value: "alien_id"}], $/kyc/idType, "chips")
idNumber = TextField("ID number", $/kyc/idNumber)
dateOfBirth = DateTimeInput($/kyc/dateOfBirth, true, false, _, _, "Date of birth")
photos = Row([front, back])
front = PhotoCapture("Front of ID", $/kyc/idFrontFileId)
back = PhotoCapture("Back of ID", $/kyc/idBackFileId)
consent = CheckBox("The customer agrees to have their ID details checked.", $/kyc/consent)
buttons = Row([cancel, submit], "end")
cancel = Button(Text("Cancel"), "default", Event("cancel"))
submit = Button(Text("Submit KYC"), "primary", Event("submit_kyc", {kyc: $/kyc}), checks=[?required($/kyc/idNumber), ?required($/kyc/dateOfBirth), ?required($/kyc/idFrontFileId), ?required($/kyc/idBackFileId), ?and([$/kyc/consent, true])])
</a2ui>

A summary or receipt. Nothing on it changes, so write the text itself and no data model:

<a2ui>
surface("receipt-1")
root = Card(Column([title, name, details]))
title = Text("### Lead registered")
name = Text("Grace Wambui, +254 712 345 678")
details = Text("Molo, Nakuru · Water tank", "caption")
</a2ui>`;

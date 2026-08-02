function buildUserModel(input) {
    const composedName = [input.first_name, input.last_name]
        .map((value) => (typeof value === 'string' ? value.trim() : ''))
        .filter(Boolean)
        .join(' ')
        .trim();
    const normalizedName = String(input['الاسم الرباعي'] || input.الاسم || composedName || '').trim();
    const normalizedRank = String(input['الدرجة/الرتبة'] || input.military_rank || '').trim();
    const normalizedUnit = String(input['الوحدة الفرعية'] || input.internal_unit || '').trim();
    const createdAt = input.created_at || new Date().toISOString();
    const fallbackDigits = String(input.uuid || '').replace(/[^a-zA-Z0-9]/g, '').slice(-6).padStart(6, '0');
    const recoveryCode = String(input.qr_recovery_code || `REC-${fallbackDigits}`).trim();
    const onLeaveRaw = input['في اجازة'];
    const onLeave = typeof onLeaveRaw === 'boolean'
        ? onLeaveRaw
        : ['true', '1', 'on', 'yes', 'نعم'].includes(String(input.on_leave || onLeaveRaw || '').trim().toLowerCase());
    const presentDates = Array.isArray(input['تواريخ الحضور'])
        ? input['تواريخ الحضور'].map((value) => String(value).trim()).filter(Boolean)
        : [];
    const absentDates = Array.isArray(input['تواريخ الغياب'])
        ? input['تواريخ الغياب'].map((value) => String(value).trim()).filter(Boolean)
        : [];

    return {
        uuid: input.uuid,
        'الاسم الرباعي': normalizedName,
        'الدرجة/الرتبة': normalizedRank,
        'الوحدة الفرعية': normalizedUnit || 'غير محدد',
        'في اجازة': onLeave,
        'تواريخ الحضور': presentDates,
        'تواريخ الغياب': absentDates,
        qr_recovery_code: recoveryCode,
        created_at: createdAt,
        updated_at: new Date().toISOString()
    };
}

module.exports = {
    buildUserModel
};

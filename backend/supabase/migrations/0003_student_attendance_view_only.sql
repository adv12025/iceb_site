-- ============================================================================
-- 0003: student attendance marks are completely view-only
-- ============================================================================
-- Students keep SELECT access to their own rows through attendance_own_select.
-- Existing rows are retained, but all direct student writes (including writes to
-- legacy unofficial rows) are removed. Official attendance remains editable only
-- through the CR-only SECURITY DEFINER RPCs installed by migration 0002.

revoke insert, update, delete on public.attendance_marks from authenticated;

drop policy attendance_own_insert on public.attendance_marks;
drop policy attendance_own_update on public.attendance_marks;
drop policy attendance_own_delete on public.attendance_marks;

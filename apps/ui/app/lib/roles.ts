// SPDX-License-Identifier: Apache-2.0
/** Owners can do everything admins can. */
export const isAdminRole = (role: string | undefined) => role === "admin" || role === "owner";

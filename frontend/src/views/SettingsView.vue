<script setup lang="ts">
import AppLayout from "@/layouts/AppLayout.vue";
import { ref, onMounted, computed } from "vue";
import { api } from "@/services/api";
import { useAuthStore } from "@/stores/auth";
import type { UserRole } from "@/types";
const auth = useAuthStore();
type ManagedUser = { id: string; name: string; email: string; role: UserRole; active: boolean };
const users = ref<ManagedUser[]>([]);
const form = ref({ name: "", email: "", password: "", role: "EDITOR" as UserRole });
const roles = computed<UserRole[]>(() => auth.isDeveloper ? ["EDITOR", "ADMIN", "DEVELOPER"] : ["EDITOR"]);
const busy = ref(false);
const message = ref("");
const resetId = ref("");
const newPassword = ref("");
const loadUsers = async () => { const { data } = await api.get("/users"); users.value = data.data; };
const run = async (action: () => Promise<unknown>) => {
  busy.value = true; message.value = "";
  try { await action(); await loadUsers(); message.value = "Saved successfully."; }
  catch { message.value = "Request failed. Check permissions and user details."; }
  finally { busy.value = false; }
};
const createUser = () => run(async () => { await api.post("/users", form.value); form.value = { name: "", email: "", password: "", role: "EDITOR" }; });
const updateUser = (id: string, data: { role?: UserRole; active?: boolean; password?: string }) => run(() => api.patch("/users/" + id, data));
const resetPassword = async () => { await updateUser(resetId.value, { password: newPassword.value }); newPassword.value = ""; resetId.value = ""; };
onMounted(() => { loadUsers().catch(() => { message.value = "Unable to load users."; }); });
</script>

<template>
  <AppLayout>
    <div class="page-header">
      <div>
        <p class="eyebrow">PLATFORM CONFIGURATION</p>
        <h1>Settings</h1>
        <p>ตั้งค่า Brand Profile, Content Strategy และ integration ของแต่ละเว็บไซต์</p>
      </div>
      <span class="status-badge progress">Production Setup</span>
    </div>

    <section class="surface-card user-management">
      <div class="um-heading"><div><p class="eyebrow">ACCESS CONTROL</p><h2>User Management</h2><p class="um-muted">Manage accounts, roles and access permissions.</p></div><span class="um-count">{{ users.length }} users</span></div>
      <p>{{ message }}</p>
      <form class="form-grid um-create" @submit.prevent="createUser">
        <label>Name<input v-model="form.name" required /></label>
        <label>Email<input v-model="form.email" type="email" required /></label>
        <label>Password<input v-model="form.password" type="password" minlength="12" maxlength="72" autocomplete="new-password" required /></label>
        <label>Role<select v-model="form.role"><option v-for="role in roles" :key="role">{{ role }}</option></select></label>
        <div class="um-create-action"><button class="um-btn um-primary" type="submit" :disabled="busy">+ Create User</button></div>
      </form>
      <h3 class="um-list-heading">Existing Users</h3>
      <div v-for="user in users" :key="user.id" class="um-user">
        <div class="um-identity"><span class="um-avatar">{{ user.name.slice(0, 2).toUpperCase() }}</span><div><strong>{{ user.name }}</strong><small>{{ user.email }}</small><div class="um-badges"><span class="um-role">{{ user.role }}</span><span :class="['um-status', user.active ? 'um-active' : 'um-inactive']">{{ user.active ? "Active" : "Disabled" }}</span><span v-if="user.id === auth.user?.id" class="um-muted">You</span></div></div></div>
        <div v-if="user.id !== auth.user?.id" class="um-actions">
          <select v-if="auth.isDeveloper" :value="user.role" :disabled="busy" @change="updateUser(user.id, { role: ($event.target as HTMLSelectElement).value as UserRole })"><option v-for="role in roles" :key="role">{{ role }}</option></select>
          <button :class="['um-btn', user.active ? 'um-danger' : 'um-primary']" :disabled="busy" @click="updateUser(user.id, { active: !user.active })">{{ user.active ? "Disable" : "Enable" }}</button>
          <button class="um-btn um-secondary" :disabled="busy" @click="resetId = user.id; newPassword = ''">Reset Password</button>
        </div>
      </div>
      <form v-if="resetId" class="um-reset" @submit.prevent="resetPassword">
        <label>New password<input v-model="newPassword" type="password" minlength="12" maxlength="72" autocomplete="new-password" required /></label>
        <button class="um-btn um-primary" :disabled="busy">Save Password</button><button class="um-btn um-secondary" type="button" @click="resetId = ''; newPassword = ''">Cancel</button>
      </form>
    </section>
    <section class="settings-grid">
      <article class="surface-card">
        <div class="card-heading">
          <div>
            <p class="eyebrow">BRAND PROFILE</p>
            <h2>Content Rules</h2>
          </div>
        </div>
        <div class="form-grid">
          <label>Language<input disabled value="English" /></label>
          <label>Tone of Voice<input disabled placeholder="Professional, natural, local expert" /></label>
          <label>Target Audience<input disabled placeholder="International travelers" /></label>
          <label>Default CTA<textarea disabled rows="3" placeholder="Book your Khao Sok experience..." /></label>
        </div>
        <div class="empty-inline">
          Brand Profile ยังจัดการจาก backend ในเวอร์ชันนี้ ส่วน Campaign และ Topic Strategy จัดการได้ที่
          <RouterLink to="/topic-focuses">Blog Topic Focus →</RouterLink>
        </div>
      </article>

      <article class="surface-card">
        <div class="card-heading">
          <div>
            <p class="eyebrow">NOTIFICATIONS</p>
            <h2>LINE Group Notification</h2>
          </div>
        </div>
        <div class="setting-row">
          <div>
            <strong>Ready for Review</strong>
            <small>Notify the content team when an article is ready.</small>
          </div>
          <span class="status-badge neutral">Future</span>
        </div>
        <div class="setting-row">
          <div>
            <strong>Published</strong>
            <small>Notify the team after successful WordPress publishing.</small>
          </div>
          <span class="status-badge neutral">Future</span>
        </div>
        <div class="setting-row">
          <div>
            <strong>System Error</strong>
            <small>Notify important integration failures.</small>
          </div>
          <span class="status-badge neutral">Future</span>
        </div>
        <div class="info-banner green">
          <strong>API keys are not shown in the frontend.</strong>
          <span>Secrets remain backend environment variables only.</span>
        </div>
      </article>
    </section>
  </AppLayout>
</template>

<style scoped>
.user-management { margin-bottom: 24px; }
.um-heading { display:flex; justify-content:space-between; align-items:center; gap:16px; margin-bottom:20px; }
.um-heading h2 { margin:4px 0; }
.um-muted { color:#66736a; font-size:13px; }
.um-count,.um-role,.um-status { border-radius:20px; padding:5px 10px; font-size:11px; font-weight:700; white-space:nowrap; }
.um-count,.um-role { background:#eef1e9; color:#42543b; }
.um-create { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:16px; padding:20px; background:#f7f8f4; border:1px solid #e3e7dd; border-radius:12px; }
.um-create-action { grid-column:1/-1; display:flex; justify-content:flex-end; }
.um-btn { appearance:none; border:1px solid transparent; border-radius:8px; padding:10px 16px; font:inherit; font-size:13px; font-weight:600; cursor:pointer; white-space:nowrap; transition:background .15s,border-color .15s; }
.um-btn:disabled { opacity:.5; cursor:not-allowed; }
.um-btn:focus-visible { outline:2px solid #5b663d; outline-offset:3px; }
.um-primary { background:#315d46; color:white; }
.um-primary:hover:not(:disabled) { background:#244a36; }
.um-secondary { background:white; color:#315d46; border-color:#cbd7cd; }
.um-secondary:hover:not(:disabled) { background:#edf3ee; }
.um-danger { background:#fff; color:#a33e38; border-color:#e7c9c5; }
.um-danger:hover:not(:disabled) { background:#fdf0ee; }
.um-list-heading { margin:24px 0 8px; font-size:15px; }
.um-user { display:flex; align-items:center; justify-content:space-between; gap:16px; padding:16px 0; border-top:1px solid #e8ebe5; }
.um-identity,.um-actions,.um-badges { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
.um-identity small { display:block; color:#66736a; margin:4px 0 8px; }
.um-avatar { width:42px; height:42px; border-radius:50%; background:#e7eee4; color:#315d46; display:grid; place-items:center; font-weight:700; }
.um-active { background:#e7f3e9; color:#28663d; }
.um-inactive { background:#f1eae7; color:#8a4940; }
.um-actions select { width:auto; min-width:120px; }
.um-reset { display:flex; flex-wrap:wrap; align-items:end; gap:12px; background:#f7f8f4; padding:16px; border-radius:10px; }
@media(max-width:760px) { .um-create { grid-template-columns:1fr; } .um-user { align-items:flex-start; flex-direction:column; } .um-actions { width:100%; } }
</style>

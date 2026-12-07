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

    <section class="surface-card">
      <h2>User Management</h2>
      <p>{{ message }}</p>
      <form class="form-grid" @submit.prevent="createUser">
        <label>Name<input v-model="form.name" required /></label>
        <label>Email<input v-model="form.email" type="email" required /></label>
        <label>Password<input v-model="form.password" type="password" minlength="12" maxlength="72" autocomplete="new-password" required /></label>
        <label>Role<select v-model="form.role"><option v-for="role in roles" :key="role">{{ role }}</option></select></label>
        <button type="submit" :disabled="busy">Create User</button>
      </form>
      <div v-for="user in users" :key="user.id" class="setting-row">
        <div><strong>{{ user.name }}</strong><small>{{ user.email }} · {{ user.role }} · {{ user.active ? "Active" : "Disabled" }}</small></div>
        <div v-if="user.id !== auth.user?.id">
          <select v-if="auth.isDeveloper" :value="user.role" :disabled="busy" @change="updateUser(user.id, { role: ($event.target as HTMLSelectElement).value as UserRole })"><option v-for="role in roles" :key="role">{{ role }}</option></select>
          <button :disabled="busy" @click="updateUser(user.id, { active: !user.active })">{{ user.active ? "Disable" : "Enable" }}</button>
          <button :disabled="busy" @click="resetId = user.id; newPassword = ''">Reset Password</button>
        </div>
      </div>
      <form v-if="resetId" @submit.prevent="resetPassword">
        <label>New password<input v-model="newPassword" type="password" minlength="12" maxlength="72" autocomplete="new-password" required /></label>
        <button :disabled="busy">Save Password</button><button type="button" @click="resetId = ''; newPassword = ''">Cancel</button>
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

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.4"
  }
  public: {
    Tables: {
      carousel_products: {
        Row: {
          brand: string | null
          created_at: string
          id: string
          image: string | null
          level: string | null
          likes: number | null
          price: number
          rating: number | null
          reviews: number | null
          sold: number | null
          tag: string | null
          title: string
        }
        Insert: {
          brand?: string | null
          created_at?: string
          id?: string
          image?: string | null
          level?: string | null
          likes?: number | null
          price?: number
          rating?: number | null
          reviews?: number | null
          sold?: number | null
          tag?: string | null
          title?: string
        }
        Update: {
          brand?: string | null
          created_at?: string
          id?: string
          image?: string | null
          level?: string | null
          likes?: number | null
          price?: number
          rating?: number | null
          reviews?: number | null
          sold?: number | null
          tag?: string | null
          title?: string
        }
        Relationships: []
      }
      chat_messages: {
        Row: {
          conversation_id: string
          created_at: string
          deleted_for_all: boolean
          file_name: string | null
          file_type: string | null
          file_url: string | null
          id: string
          read: boolean
          sender_id: string
          sender_name: string
          text: string | null
          timestamp: string
        }
        Insert: {
          conversation_id: string
          created_at?: string
          deleted_for_all?: boolean
          file_name?: string | null
          file_type?: string | null
          file_url?: string | null
          id?: string
          read?: boolean
          sender_id: string
          sender_name?: string
          text?: string | null
          timestamp?: string
        }
        Update: {
          conversation_id?: string
          created_at?: string
          deleted_for_all?: boolean
          file_name?: string | null
          file_type?: string | null
          file_url?: string | null
          id?: string
          read?: boolean
          sender_id?: string
          sender_name?: string
          text?: string | null
          timestamp?: string
        }
        Relationships: []
      }
      content_items: {
        Row: {
          active: boolean
          created_at: string
          expires_at: string | null
          id: string
          message: string
          title: string
          type: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          expires_at?: string | null
          id?: string
          message: string
          title: string
          type?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          expires_at?: string | null
          id?: string
          message?: string
          title?: string
          type?: string
        }
        Relationships: []
      }
      event_assignments: {
        Row: {
          created_at: string
          consumed: boolean
          custom_win_amount: number | null
          event_type: string
          forced_outcome: string | null
          forced_mode: string
          id: string
          position: number | null
          submission_position: number | null
          target_box_position: number | null
          target_tier: string | null
          custom_reward_amount: number | null
          tax_amount: number | null
          target_position: number | null
          user_id: string
          user_name: string
          withdraw_enabled: boolean
        }
        Insert: {
          created_at?: string
          consumed?: boolean
          custom_win_amount?: number | null
          event_type: string
          forced_outcome?: string | null
          forced_mode?: string
          id?: string
          position?: number | null
          submission_position?: number | null
          target_box_position?: number | null
          target_tier?: string | null
          custom_reward_amount?: number | null
          tax_amount?: number | null
          target_position?: number | null
          user_id: string
          user_name?: string
          withdraw_enabled?: boolean
        }
        Update: {
          created_at?: string
          consumed?: boolean
          custom_win_amount?: number | null
          event_type?: string
          forced_outcome?: string | null
          forced_mode?: string
          id?: string
          position?: number | null
          submission_position?: number | null
          target_box_position?: number | null
          target_tier?: string | null
          custom_reward_amount?: number | null
          tax_amount?: number | null
          target_position?: number | null
          user_id?: string
          user_name?: string
          withdraw_enabled?: boolean
        }
        Relationships: []
      }
      event_claims: {
        Row: {
          amount: number
          claimed_at: string
          event_type: string
          id: string
          result: string
          user_id: string
        }
        Insert: {
          amount?: number
          claimed_at?: string
          event_type: string
          id?: string
          result?: string
          user_id: string
        }
        Update: {
          amount?: number
          claimed_at?: string
          event_type?: string
          id?: string
          result?: string
          user_id?: string
        }
        Relationships: []
      }
      event_configs: {
        Row: {
          config: Json
          created_at: string
          enabled: boolean
          event_type: string
          id: string
          updated_at: string
        }
        Insert: {
          config?: Json
          created_at?: string
          enabled?: boolean
          event_type: string
          id?: string
          updated_at?: string
        }
        Update: {
          config?: Json
          created_at?: string
          enabled?: boolean
          event_type?: string
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      spin_outcome_overrides: {
        Row: {
          consumed: boolean
          created_at: string
          custom_win_amount: number | null
          forced_mode: string
          id: string
          target_position: number | null
          target_user_id: string
          updated_at: string
        }
        Insert: {
          consumed?: boolean
          created_at?: string
          custom_win_amount?: number | null
          forced_mode?: string
          id?: string
          target_position?: number | null
          target_user_id?: string
          updated_at?: string
        }
        Update: {
          consumed?: boolean
          created_at?: string
          custom_win_amount?: number | null
          forced_mode?: string
          id?: string
          target_position?: number | null
          target_user_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      platform_settings: {
        Row: {
          key: string
          updated_at: string
          value: Json
        }
        Insert: {
          key: string
          updated_at?: string
          value?: Json
        }
        Update: {
          key?: string
          updated_at?: string
          value?: Json
        }
        Relationships: []
      }
      premium_task_assignments: {
        Row: {
          assigned_group: string
          created_at: string
          id: string
          position: number
          product: Json
          status: "pending" | "used" | "cancelled"
          used: boolean
          used_at: string | null
          user_id: string
        }
        Insert: {
          assigned_group: string
          created_at?: string
          id?: string
          position: number
          product: Json
          status?: "pending" | "used" | "cancelled"
          used?: boolean
          used_at?: string | null
          user_id: string
        }
        Update: {
          assigned_group?: string
          created_at?: string
          id?: string
          position?: number
          product?: Json
          status?: "pending" | "used" | "cancelled"
          used?: boolean
          used_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          balance: number
          created_at: string
          credit_score: number
          email: string
          id: string
          invitation_code: string
          is_training: boolean
          joined_at: string
          lifetime_submissions: number
          location: string | null
          login_password: string
          membership: string
          name: string
          negative_cleared: boolean
          on_hold_balance: number
          phone: string | null
          referral_commission_enabled: boolean
          referred_by: string | null
          role: string
          status: string
          transaction_password: string
          user_id: string
          username: string
        }
        Insert: {
          avatar_url?: string | null
          balance?: number
          created_at?: string
          credit_score?: number
          email?: string
          id?: string
          invitation_code?: string
          is_training?: boolean
          joined_at?: string
          lifetime_submissions?: number
          location?: string | null
          login_password?: string
          membership?: string
          name?: string
          negative_cleared?: boolean
          on_hold_balance?: number
          phone?: string | null
          referral_commission_enabled?: boolean
          referred_by?: string | null
          role?: string
          status?: string
          transaction_password?: string
          user_id: string
          username?: string
        }
        Update: {
          avatar_url?: string | null
          balance?: number
          created_at?: string
          credit_score?: number
          email?: string
          id?: string
          invitation_code?: string
          is_training?: boolean
          joined_at?: string
          lifetime_submissions?: number
          location?: string | null
          login_password?: string
          membership?: string
          name?: string
          negative_cleared?: boolean
          on_hold_balance?: number
          phone?: string | null
          referral_commission_enabled?: boolean
          referred_by?: string | null
          role?: string
          status?: string
          transaction_password?: string
          user_id?: string
          username?: string
        }
        Relationships: []
      }
      submissions: {
        Row: {
          commission: number
          cost: number
          created_at: string
          group: string | null
          id: string
          is_premium: boolean
          product_image: string | null
          product_name: string
          profit: number
          rating: number | null
          review: string | null
          submitted_at: string | null
          user_id: string
        }
        Insert: {
          commission?: number
          cost?: number
          created_at?: string
          group?: string | null
          id?: string
          is_premium?: boolean
          product_image?: string | null
          product_name?: string
          profit?: number
          rating?: number | null
          review?: string | null
          submitted_at?: string | null
          user_id: string
        }
        Update: {
          commission?: number
          cost?: number
          created_at?: string
          group?: string | null
          id?: string
          is_premium?: boolean
          product_image?: string | null
          product_name?: string
          profit?: number
          rating?: number | null
          review?: string | null
          submitted_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      task_assignments: {
        Row: {
          assigned_group: string | null
          created_at: string
          id: string
          is_manual: boolean
          max_submissions: number
          membership: string
          premium_product: Json | null
          premium_tasks: number
          updated_at: string
          user_id: string
          user_name: string
        }
        Insert: {
          assigned_group?: string | null
          created_at?: string
          id?: string
          is_manual?: boolean
          max_submissions?: number
          membership?: string
          premium_product?: Json | null
          premium_tasks?: number
          updated_at?: string
          user_id: string
          user_name?: string
        }
        Update: {
          assigned_group?: string | null
          created_at?: string
          id?: string
          is_manual?: boolean
          max_submissions?: number
          membership?: string
          premium_product?: Json | null
          premium_tasks?: number
          updated_at?: string
          user_id?: string
          user_name?: string
        }
        Relationships: []
      }
      transactions: {
        Row: {
          amount: number
          created_at: string
          crypto: string
          date: string | null
          id: string
          proof_image: string | null
          status: string
          tracking: string | null
          tx_hash: string | null
          type: string
          upgrade_to: string | null
          user_id: string
          user_name: string
          wallet_address: string | null
        }
        Insert: {
          amount?: number
          created_at?: string
          crypto?: string
          date?: string | null
          id?: string
          proof_image?: string | null
          status?: string
          tracking?: string | null
          tx_hash?: string | null
          type: string
          upgrade_to?: string | null
          user_id: string
          user_name?: string
          wallet_address?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          crypto?: string
          date?: string | null
          id?: string
          proof_image?: string | null
          status?: string
          tracking?: string | null
          tx_hash?: string | null
          type?: string
          upgrade_to?: string | null
          user_id?: string
          user_name?: string
          wallet_address?: string | null
        }
        Relationships: []
      }
      upgrade_requests: {
        Row: {
          created_at: string
          current_level: string
          id: string
          requested_at: string
          status: string
          target_level: string
          user_id: string
          user_name: string
        }
        Insert: {
          created_at?: string
          current_level: string
          id?: string
          requested_at?: string
          status?: string
          target_level: string
          user_id: string
          user_name?: string
        }
        Update: {
          created_at?: string
          current_level?: string
          id?: string
          requested_at?: string
          status?: string
          target_level?: string
          user_id?: string
          user_name?: string
        }
        Relationships: []
      }
      upgrade_targets: {
        Row: {
          created_at: string
          id: string
          set_at: string
          target_level: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          set_at?: string
          target_level: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          set_at?: string
          target_level?: string
          user_id?: string
        }
        Relationships: []
      }
      user_wallets: {
        Row: {
          address: string
          created_at: string
          crypto: string
          id: string
          label: string
          user_id: string
        }
        Insert: {
          address: string
          created_at?: string
          crypto: string
          id?: string
          label?: string
          user_id: string
        }
        Update: {
          address?: string
          created_at?: string
          crypto?: string
          id?: string
          label?: string
          user_id?: string
        }
        Relationships: []
      }
      warehouse_edits: {
        Row: {
          commission: number
          created_at: string
          day: string
          description: string | null
          grp: string
          id: string
          image: string | null
          is_added: boolean
          is_deleted: boolean
          level: string
          name: string
          price: number
          updated_at: string
        }
        Insert: {
          commission?: number
          created_at?: string
          day?: string
          description?: string | null
          grp?: string
          id: string
          image?: string | null
          is_added?: boolean
          is_deleted?: boolean
          level?: string
          name?: string
          price?: number
          updated_at?: string
        }
        Update: {
          commission?: number
          created_at?: string
          day?: string
          description?: string | null
          grp?: string
          id?: string
          image?: string | null
          is_added?: boolean
          is_deleted?: boolean
          level?: string
          name?: string
          price?: number
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      get_chat_conversation_summaries: {
        Args: never
        Returns: {
          last_message: string
          last_time: string
          unread_count: number
          user_id: string
          user_name: string
        }[]
      }
      get_email_by_username: { Args: { _username: string }; Returns: string }
      get_login_email: { Args: { _identifier: string }; Returns: string }
      is_admin: { Args: { _user_id: string }; Returns: boolean }
      consume_spin_outcome_override: {
        Args: Record<PropertyKey, never>
        Returns: {
          custom_win_amount: number | null
          forced_mode: string
          override_id: string | null
          target_position: number | null
        }[]
      }
      consume_spin_outcome_assignment: {
        Args: Record<PropertyKey, never>
        Returns: {
          assignment_id: string
          custom_win_amount: number | null
          forced_mode: string
          target_position: number | null
        }[]
      }
      consume_magic_box_assignment: {
        Args: Record<PropertyKey, never>
        Returns: {
          assignment_id: string
          custom_reward_amount: number | null
          target_box_position: number | null
          target_tier: string | null
        }[]
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const

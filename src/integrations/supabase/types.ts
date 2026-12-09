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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      private_drafts: {
        Row: {
          body: string
          brand: string
          created_at: string
          draft_name: string
          heading: string
          id: string
          job_id: string | null
          model: string
          product: string
          provenance: string
          rating: number
          shopify_product_id: string | null
          updated_at: string
          user_id: string
          writing_context: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          body: string
          brand?: string
          created_at?: string
          draft_name?: string
          heading?: string
          id: string
          job_id?: string | null
          model?: string
          product: string
          provenance?: string
          rating: number
          shopify_product_id?: string | null
          updated_at?: string
          user_id: string
          writing_context?: NonNullable<Json>
        }
        Update: {
          body?: string
          brand?: string
          created_at?: string
          draft_name?: string
          heading?: string
          id?: string
          job_id?: string | null
          model?: string
          product?: string
          provenance?: string
          rating?: number
          shopify_product_id?: string | null
          updated_at?: string
          user_id?: string
          writing_context?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "private_drafts_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "private_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      private_jobs: {
        Row: {
          background: boolean
          created_at: string
          foreground_expires: string | null
          foreground_token: string | null
          id: string
          last_checkpoint: string | null
          progress: NonNullable<Json>
          queue_position: number
          revision: number
          run_selected: boolean
          snapshot: NonNullable<Json>
          state: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          background?: boolean
          created_at?: string
          foreground_expires?: string | null
          foreground_token?: string | null
          id: string
          last_checkpoint?: string | null
          progress?: NonNullable<Json>
          queue_position?: number
          revision?: number
          run_selected?: boolean
          snapshot: NonNullable<Json>
          state?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          background?: boolean
          created_at?: string
          foreground_expires?: string | null
          foreground_token?: string | null
          id?: string
          last_checkpoint?: string | null
          progress?: NonNullable<Json>
          queue_position?: number
          revision?: number
          run_selected?: boolean
          snapshot?: NonNullable<Json>
          state?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      private_product_research: {
        Row: {
          created_at: string
          dossier: string
          product_key: string
          product_name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dossier: string
          product_key: string
          product_name: string
          user_id: string
        }
        Update: {
          created_at?: string
          dossier?: string
          product_key?: string
          product_name?: string
          user_id?: string
        }
        Relationships: []
      }
      private_queue_control: {
        Row: {
          enabled: boolean
          failures: number
          job_id: string | null
          job_revision: number | null
          last_attempt: string | null
          lease: string | null
          lease_expires: string | null
          next_at: string
          phase: string
          reason: string
          slots: NonNullable<Json>
          stalled: number
          turn: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          failures?: number
          job_id?: string | null
          job_revision?: number | null
          last_attempt?: string | null
          lease?: string | null
          lease_expires?: string | null
          next_at?: string
          phase?: string
          reason?: string
          slots?: NonNullable<Json>
          stalled?: number
          turn?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          enabled?: boolean
          failures?: number
          job_id?: string | null
          job_revision?: number | null
          last_attempt?: string | null
          lease?: string | null
          lease_expires?: string | null
          next_at?: string
          phase?: string
          reason?: string
          slots?: NonNullable<Json>
          stalled?: number
          turn?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "private_queue_control_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "private_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      private_queue_log: {
        Row: {
          created_at: string
          duration_ms: number
          id: number
          job_id: string | null
          keys_off: number
          keys_total: number
          note: string
          product: string
          rate_limited: number
          requests: number
          saved: number
          step: string
          user_id: string
          wait_seconds: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duration_ms?: number
          id?: never
          job_id?: string | null
          keys_off?: number
          keys_total?: number
          note?: string
          product?: string
          rate_limited?: number
          requests?: number
          saved?: number
          step: string
          user_id: string
          wait_seconds?: number
        }
        Update: {
          created_at?: string
          duration_ms?: number
          id?: never
          job_id?: string | null
          keys_off?: number
          keys_total?: number
          note?: string
          product?: string
          rate_limited?: number
          requests?: number
          saved?: number
          step?: string
          user_id?: string
          wait_seconds?: number
        }
        Relationships: []
      }
      private_queue_runtime: {
        Row: {
          id: boolean
          ready: boolean
          schedule_job_id: number | null
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          ready?: boolean
          schedule_job_id?: number | null
        }
        Update: {
          id?: boolean
          ready?: boolean
          schedule_job_id?: number | null
        }
        Relationships: []
      }
      private_saved_keys: {
        Row: {
          ciphertext: string
          created_at: string
          fingerprint: string
          id: string
          provider: string
        }
        ComputedFields: never
        Insert: {
          ciphertext: string
          created_at?: string
          fingerprint: string
          id?: string
          provider: string
        }
        Update: {
          ciphertext?: string
          created_at?: string
          fingerprint?: string
          id?: string
          provider?: string
        }
        Relationships: []
      }
      shop_products: {
        Row: {
          handle: string
          shopify_id: number
          title: string
          title_key: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          handle: string
          shopify_id: number
          title: string
          title_key: string
          updated_at?: string
        }
        Update: {
          handle?: string
          shopify_id?: number
          title?: string
          title_key?: string
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      abort_private_queue: {
        Args: { p_token: string; p_user: string }
        Returns: undefined
      }
      checkpoint_claimed_private_job: {
        Args: {
          p_checkpoint: string
          p_drafts: Json
          p_job_id: string
          p_progress: Json
          p_revision: number
          p_state: string
          p_token: string
        }
        Returns: number
      }
      checkpoint_private_job: {
        Args: {
          p_drafts: Json
          p_job_id: string
          p_progress: Json
          p_state: string
        }
        Returns: undefined
      }
      claim_private_foreground: { Args: { p_job: string }; Returns: Json }
      claim_private_queue: { Args: Record<PropertyKey, never>; Returns: Json }
      configure_private_queue: { Args: { p_jobs: Json }; Returns: undefined }
      control_private_queue: {
        Args: { p_action: string; p_jobs: string[] }
        Returns: undefined
      }
      delete_private_queue_job: { Args: { p_job: string }; Returns: undefined }
      dispatch_private_queue: {
        Args: { p_token: string; p_user: string }
        Returns: boolean
      }
      finish_private_queue: {
        Args: {
          p_delay: number
          p_drafts: Json
          p_failures: number
          p_progress: Json
          p_reason: string
          p_slots: Json
          p_stalled: number
          p_token: string
          p_turn: number
          p_user: string
        }
        Returns: undefined
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      list_private_draft_sessions: {
        Args: Record<PropertyKey, never>
        Returns: {
          draft_count: number
          job_id: string
          last_saved_at: string
          product_count: number
          products: string[]
          session_key: string
          started_at: string
        }[]
      }
    }
    Enums: {
      app_role: "admin"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin"],
    },
  },
} as const

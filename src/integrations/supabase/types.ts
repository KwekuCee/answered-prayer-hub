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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      audit_logs: {
        Row: {
          action: string
          created_at: string
          details: string | null
          id: string
          target_id: string | null
          target_type: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          details?: string | null
          id?: string
          target_id?: string | null
          target_type?: string | null
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          details?: string | null
          id?: string
          target_id?: string | null
          target_type?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      bus_points: {
        Row: {
          created_at: string
          departure_time: string | null
          id: string
          location: string
          name: string
          program_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          departure_time?: string | null
          id?: string
          location?: string
          name: string
          program_id?: string | null
        }
        Update: {
          created_at?: string
          departure_time?: string | null
          id?: string
          location?: string
          name?: string
          program_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bus_points_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
        ]
      }
      churches: {
        Row: {
          confirmed: number
          created_at: string
          id: string
          name: string
          target: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          confirmed?: number
          created_at?: string
          id?: string
          name: string
          target?: number
          updated_at?: string
        }
        Update: {
          confirmed?: number
          created_at?: string
          id?: string
          name?: string
          target?: number
          updated_at?: string
        }
        Relationships: []
      }
      inviters: {
        Row: {
          church_id: string
          confirmed_count: number
          created_at: string
          email: string
          full_name: string
          id: string
          invite_count: number
          phone: string
        }
        ComputedFields: never
        Insert: {
          church_id: string
          confirmed_count?: number
          created_at?: string
          email: string
          full_name: string
          id?: string
          invite_count?: number
          phone: string
        }
        Update: {
          church_id?: string
          confirmed_count?: number
          created_at?: string
          email?: string
          full_name?: string
          id?: string
          invite_count?: number
          phone?: string
        }
        Relationships: [
          {
            foreignKeyName: "inviters_church_id_fkey"
            columns: ["church_id"]
            isOneToOne: false
            referencedRelation: "churches"
            referencedColumns: ["id"]
          },
        ]
      }
      live_chats: {
        Row: {
          created_at: string
          id: string
          is_deleted: boolean
          message: string
          user_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_deleted?: boolean
          message: string
          user_name?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_deleted?: boolean
          message?: string
          user_name?: string
        }
        Relationships: []
      }
      live_participants: {
        Row: {
          contact: string | null
          id: string
          joined_at: string
          location: string | null
          name: string | null
          program_id: string | null
          viewer_key: string | null
        }
        ComputedFields: never
        Insert: {
          contact?: string | null
          id?: string
          joined_at?: string
          location?: string | null
          name?: string | null
          program_id?: string | null
          viewer_key?: string | null
        }
        Update: {
          contact?: string | null
          id?: string
          joined_at?: string
          location?: string | null
          name?: string | null
          program_id?: string | null
          viewer_key?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "live_participants_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
        ]
      }
      live_presence_events: {
        Row: {
          created_at: string
          event: string
          id: string
          metadata: Json | null
          viewer_key: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event: string
          id?: string
          metadata?: Json | null
          viewer_key?: string | null
        }
        Update: {
          created_at?: string
          event?: string
          id?: string
          metadata?: Json | null
          viewer_key?: string | null
        }
        Relationships: []
      }
      live_presence_samples: {
        Row: {
          count: number
          id: string
          recorded_at: string
        }
        ComputedFields: never
        Insert: {
          count?: number
          id?: string
          recorded_at?: string
        }
        Update: {
          count?: number
          id?: string
          recorded_at?: string
        }
        Relationships: []
      }
      live_stream_settings: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          stream_url?: string
          updated_at: string
          url: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          stream_url?: string
          updated_at?: string
          url?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          stream_url?: string
          updated_at?: string
          url?: string
        }
        Relationships: []
      }
      live_platform_metrics: {
        Row: {
          external_stream_id: string
          last_synced_at: string | null
          native_live_viewers: number
          native_total_views: number
          platform: string
          source_mode: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          external_stream_id?: string
          last_synced_at?: string | null
          native_live_viewers?: number
          native_total_views?: number
          platform: string
          source_mode?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          external_stream_id?: string
          last_synced_at?: string | null
          native_live_viewers?: number
          native_total_views?: number
          platform?: string
          source_mode?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      live_stream_watchers: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          last_seen: string
          platform: string
          referrer: string
          session_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          last_seen?: string
          platform?: string
          referrer?: string
          session_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          last_seen?: string
          platform?: string
          referrer?: string
          session_id?: string
        }
        Relationships: []
      }
      members: {
        Row: {
          church_id: string
          confirmed: boolean
          created_at: string
          date_of_birth: string | null
          email: string | null
          full_name: string
          id: string
          inviter_id: string | null
          inviter_notified_at: string | null
          location: string | null
          occupation: string | null
          phone: string
        }
        ComputedFields: never
        Insert: {
          church_id: string
          confirmed?: boolean
          created_at?: string
          date_of_birth?: string | null
          email?: string | null
          full_name: string
          id?: string
          inviter_id?: string | null
          inviter_notified_at?: string | null
          location?: string | null
          occupation?: string | null
          phone: string
        }
        Update: {
          church_id?: string
          confirmed?: boolean
          created_at?: string
          date_of_birth?: string | null
          email?: string | null
          full_name?: string
          id?: string
          inviter_id?: string | null
          inviter_notified_at?: string | null
          location?: string | null
          occupation?: string | null
          phone?: string
        }
        Relationships: [
          {
            foreignKeyName: "members_church_id_fkey"
            columns: ["church_id"]
            isOneToOne: false
            referencedRelation: "churches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "members_inviter_id_fkey"
            columns: ["inviter_id"]
            isOneToOne: false
            referencedRelation: "inviters"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          church_id: string | null
          created_at: string
          email: string
          full_name: string
          id: string
          phone: string | null
          user_id: string
          username: string
        }
        ComputedFields: never
        Insert: {
          church_id?: string | null
          created_at?: string
          email: string
          full_name: string
          id?: string
          phone?: string | null
          user_id: string
          username: string
        }
        Update: {
          church_id?: string | null
          created_at?: string
          email?: string
          full_name?: string
          id?: string
          phone?: string | null
          user_id?: string
          username?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_church_id_fkey"
            columns: ["church_id"]
            isOneToOne: false
            referencedRelation: "churches"
            referencedColumns: ["id"]
          },
        ]
      }
      programs: {
        Row: {
          completed_at: string | null
          created_at: string
          id: string
          is_active: boolean
          location_name: string
          map_iframe_url: string | null
          name: string
          start_date: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          location_name?: string
          map_iframe_url?: string | null
          name: string
          start_date?: string | null
          updated_at?: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          location_name?: string
          map_iframe_url?: string | null
          name?: string
          start_date?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      shop_orders: {
        Row: {
          created_at: string
          customer_email: string | null
          customer_name: string
          customer_phone: string
          delivery_address: string
          delivery_city: string
          delivery_notes: string | null
          id: string
          items: NonNullable<Json>
          order_number: string
          payment_confirmed: boolean
          payment_confirmed_at: string | null
          payment_method: string
          payment_reference: string | null
          status: string
          total_amount: number
          whatsapp_notified: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          customer_email?: string | null
          customer_name: string
          customer_phone: string
          delivery_address?: string
          delivery_city?: string
          delivery_notes?: string | null
          id?: string
          items?: NonNullable<Json>
          order_number: string
          payment_confirmed?: boolean
          payment_confirmed_at?: string | null
          payment_method?: string
          payment_reference?: string | null
          status?: string
          total_amount?: number
          whatsapp_notified?: boolean
        }
        Update: {
          created_at?: string
          customer_email?: string | null
          customer_name?: string
          customer_phone?: string
          delivery_address?: string
          delivery_city?: string
          delivery_notes?: string | null
          id?: string
          items?: NonNullable<Json>
          order_number?: string
          payment_confirmed?: boolean
          payment_confirmed_at?: string | null
          payment_method?: string
          payment_reference?: string | null
          status?: string
          total_amount?: number
          whatsapp_notified?: boolean
        }
        Relationships: []
      }
      shop_products: {
        Row: {
          category: string
          created_at: string
          description: string
          id: string
          image_url: string
          is_active: boolean
          name: string
          price: number
          stock: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          description?: string
          id?: string
          image_url?: string
          is_active?: boolean
          name: string
          price?: number
          stock?: number
          updated_at?: string
        }
        Update: {
          category?: string
          created_at?: string
          description?: string
          id?: string
          image_url?: string
          is_active?: boolean
          name?: string
          price?: number
          stock?: number
          updated_at?: string
        }
        Relationships: []
      }
      shop_settings: {
        Row: {
          created_at: string
          id: string
          store_notice: string
          updated_at: string
          whatsapp_number: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          store_notice?: string
          updated_at?: string
          whatsapp_number?: string
        }
        Update: {
          created_at?: string
          id?: string
          store_notice?: string
          updated_at?: string
          whatsapp_number?: string
        }
        Relationships: []
      }
      testimonials: {
        Row: {
          author_name: string
          church_name: string | null
          content: string
          created_at: string
          id: string
          is_approved: boolean
        }
        ComputedFields: never
        Insert: {
          author_name: string
          church_name?: string | null
          content: string
          created_at?: string
          id?: string
          is_approved?: boolean
        }
        Update: {
          author_name?: string
          church_name?: string | null
          content?: string
          created_at?: string
          id?: string
          is_approved?: boolean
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
      sms_broadcasts: {
        Row: {
          id: string
          title: string
          message_template: string
          target_link: string
          sender_id: string
          provider: string
          total_recipients: number
          successful_count: number
          failed_count: number
          created_by: string | null
          church_id: string | null
          status: string
          created_at: string
          completed_at: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          title: string
          message_template: string
          target_link: string
          sender_id?: string
          provider?: string
          total_recipients?: number
          successful_count?: number
          failed_count?: number
          created_by?: string | null
          church_id?: string | null
          status?: string
          created_at?: string
          completed_at?: string | null
        }
        Update: {
          id?: string
          title?: string
          message_template?: string
          target_link?: string
          sender_id?: string
          provider?: string
          total_recipients?: number
          successful_count?: number
          failed_count?: number
          created_by?: string | null
          church_id?: string | null
          status?: string
          created_at?: string
          completed_at?: string | null
        }
        Relationships: []
      }
      sms_messages: {
        Row: {
          id: string
          broadcast_id: string | null
          attendee_id: string | null
          attendee_name: string | null
          phone_raw: string
          phone_e164: string
          rendered_message: string
          status: string
          provider_message_id: string | null
          error_message: string | null
          sent_at: string | null
          created_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          broadcast_id?: string | null
          attendee_id?: string | null
          attendee_name?: string | null
          phone_raw: string
          phone_e164?: string
          rendered_message: string
          status?: string
          provider_message_id?: string | null
          error_message?: string | null
          sent_at?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          broadcast_id?: string | null
          attendee_id?: string | null
          attendee_name?: string | null
          phone_raw?: string
          phone_e164?: string
          rendered_message?: string
          status?: string
          provider_message_id?: string | null
          error_message?: string | null
          sent_at?: string | null
          created_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      current_admin_church: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      delete_admin_user: { Args: { target_user_id: string }; Returns: boolean }
      get_public_shop_settings: {
        Args: Record<PropertyKey, never>
        Returns: {
          store_notice: string
          updated_at: string
          whatsapp_number: string
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      list_public_inviters: {
        Args: Record<PropertyKey, never>
        Returns: {
          church_id: string
          church_name: string
          full_name: string
          id: string
        }[]
      }
      public_member_count: { Args: Record<PropertyKey, never>; Returns: number }
    }
    Enums: {
      app_role: "super_admin" | "church_admin"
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
      app_role: ["super_admin", "church_admin"],
    },
  },
} as const

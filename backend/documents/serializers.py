from rest_framework import serializers
from .models import Document


class DocumentSerializer(serializers.ModelSerializer):
    """Serializer for Document model"""
    uploaded_by_name = serializers.SerializerMethodField()
    file_size = serializers.SerializerMethodField()
    file_url = serializers.SerializerMethodField()
    
    class Meta:
        model = Document
        fields = [
            'id', 'title', 'description', 'document_type', 'file', 
            'uploaded_by', 'uploaded_by_name', 'created_at', 
            'updated_at', 'file_size', 'file_url'
        ]
        read_only_fields = ['id', 'uploaded_by', 'created_at', 'updated_at']
    
    def get_uploaded_by_name(self, obj):
        # Use the name field from the User model instead of first_name and last_name
        return obj.uploaded_by.name if obj.uploaded_by else "Unknown User"
    
    def get_file_size(self, obj):
        try:
            # Return file size in KB
            return round(obj.file.size / 1024, 2)
        except:
            return 0
    
    def get_file_url(self, obj):
        request = self.context.get('request')
        if request and obj.file:
            return request.build_absolute_uri(obj.file.url)
        return None


class DocumentCreateSerializer(serializers.ModelSerializer):
    """Serializer for creating documents"""
    class Meta:
        model = Document
        fields = ['title', 'description', 'document_type', 'file'] 